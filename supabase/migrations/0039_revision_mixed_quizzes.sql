-- A mixed test ("All subjects mixed") leaves out religious education, so a child who studies CRE is not given IRE
-- questions, or the other way round. Choosing the subject or one of its topics works as before.
-- One function changes, by one condition. No table, saved test or question changes.

create or replace function revision_start_attempt(
  p_student uuid, p_request uuid, p_mode text, p_grade text, p_subject uuid, p_topic uuid,
  p_difficulty text, p_count int, p_minutes int, p_assessment uuid
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid; v_title text; v_count int := least(greatest(coalesce(p_count, 10), 1), 50); v_minutes int := p_minutes;
  v_grade text := p_grade; v_subject uuid := p_subject; v_topic revision_topics%rowtype; v_paper revision_assessments%rowtype;
  v_n int; v_total int; v_subject_name text;
begin
  perform _revision_require_student(p_student);
  select id into v_id from revision_attempts where student_id = p_student and request_id = p_request;
  if found then return v_id; end if;

  if p_mode = 'assessment' then
    select * into v_paper from revision_assessments a where a.id = p_assessment
      and (a.status = 'published' or exists (select 1 from revision_assignments g where g.assessment_id = a.id and g.student_id = p_student));
    if not found then raise exception 'revision:not_found'; end if;
    v_grade := v_paper.grade_code; v_subject := v_paper.subject_id; v_minutes := v_paper.duration_minutes; v_title := v_paper.title;
  elsif p_mode = 'topic' then
    select * into v_topic from revision_topics where id = p_topic;
    if not found then raise exception 'revision:not_found'; end if;
    v_grade := v_topic.grade_code; v_subject := v_topic.subject_id; v_title := v_topic.name;
  elsif p_mode not in ('quick', 'random', 'timed', 'exam', 'weak') then
    raise exception 'revision:bad_mode';
  elsif p_mode in ('timed', 'exam') and (v_subject is null or v_minutes is null) then
    raise exception 'revision:bad_mode';
  end if;
  if v_minutes is not null and v_minutes not between 1 and 240 then raise exception 'revision:bad_mode'; end if;
  select name into v_subject_name from subjects where id = v_subject;
  v_title := coalesce(v_title, case p_mode
    when 'quick' then 'Quick practice' when 'random' then 'Random quiz' when 'timed' then 'Timed test'
    when 'exam' then 'Practice examination' else 'Practise again' end || coalesce(': ' || v_subject_name, ''));

  insert into revision_attempts (student_id, request_id, mode, title, grade_code, subject_id, topic_id, assessment_id, deadline_at)
  values (p_student, p_request, p_mode, v_title, v_grade, v_subject, v_topic.id, v_paper.id,
          case when v_minutes is not null then now() + make_interval(mins => v_minutes) end)
  on conflict (student_id, request_id) do nothing
  returning id into v_id;
  if v_id is null then -- the same tap arrived twice at the same moment
    select id into v_id from revision_attempts where student_id = p_student and request_id = p_request;
    return v_id;
  end if;

  with picked as (
    -- A set paper: its own questions, in its own order.
    select q.id, aq.position::bigint as rank
    from revision_assessment_questions aq join revision_questions q on q.id = aq.question_id
    where p_mode = 'assessment' and aq.assessment_id = p_assessment and q.status = 'approved'
    union all
    -- Everything else: a fresh mix, spread over the topics, with questions not seen lately first.
    select c.id, row_number() over (order by (c.weak is null), c.turn, c.shuffle)
    from (
      select q.id, w.rank as weak, random() as shuffle,
             row_number() over (partition by q.topic_id order by seen.at nulls first, random()) as turn
      from revision_questions q
      join subjects s on s.id = q.subject_id and s.active
      left join lateral (
        select max(a.started_at) as at from revision_attempt_items i join revision_attempts a on a.id = i.attempt_id
        where i.student_id = p_student and i.question_id = q.id
      ) seen on true
      left join (
        select tp.topic_id, row_number() over (order by tp.recent_percent, tp.updated_at) as rank
        from revision_topic_progress tp join revision_topics t on t.id = tp.topic_id
        where p_mode = 'weak' and tp.student_id = p_student and tp.recent_percent < 80
          and t.grade_code = v_grade and (v_subject is null or t.subject_id = v_subject)
        order by tp.recent_percent, tp.updated_at limit 3
      ) w on w.topic_id = q.topic_id
      where p_mode <> 'assessment' and q.status = 'approved' and q.grade_code = v_grade
        and (v_subject is null or q.subject_id = v_subject)
        -- With no subject chosen, CRE and IRE stay out, except a weak topic this student has already practised.
        and (v_subject is not null or s.name not ilike '%religious%' or w.topic_id is not null)
        and (p_mode <> 'topic' or q.topic_id = p_topic)
        and (p_difficulty is null or q.difficulty = p_difficulty)
        and (p_mode <> 'random' or q.kind in ('multiple_choice', 'true_false', 'fill_blank'))
        and (p_mode <> 'quick' or q.kind <> 'long_answer')
    ) c
    order by 2
    limit case when p_mode = 'assessment' then 100 else v_count end
  )
  insert into revision_attempt_items (attempt_id, student_id, position, question_id, topic_id, marks, question, answer_key)
  select v_id, p_student,
         row_number() over (order by case when p_mode = 'exam'
           then array_position(array['multiple_choice', 'true_false', 'fill_blank', 'short_answer', 'long_answer'], q.kind) else 0 end, p.rank),
         q.id, q.topic_id, q.marks,
         jsonb_build_object('kind', q.kind, 'difficulty', q.difficulty, 'prompt', q.prompt, 'figure', q.figure, 'origin', q.origin,
           'source', case when q.origin = 'official' then q.source_note end, 'topic', t.name, 'subject', s.name,
           -- Multiple-choice options are shuffled for every test; true/false keeps its order.
           'options', (select jsonb_agg(jsonb_build_object('id', o.id, 'text', o.body)
                         order by case when q.kind = 'multiple_choice' then random() else o.position end)
                       from revision_options o where o.question_id = q.id)),
         jsonb_build_object('option', (select o.id from revision_options o where o.question_id = q.id and o.is_correct),
           'accepted', to_jsonb(k.accepted), 'points', k.marking_points, 'model_answer', k.model_answer,
           'explanation', q.explanation, 'common_mistake', q.common_mistake)
  from picked p
  join revision_questions q on q.id = p.id
  join revision_topics t on t.id = q.topic_id
  join subjects s on s.id = q.subject_id
  join revision_answer_keys k on k.question_id = q.id;

  select count(*), coalesce(sum(marks), 0) into v_n, v_total from revision_attempt_items where attempt_id = v_id;
  if v_n = 0 then raise exception 'revision:no_questions'; end if; -- undoes the empty test too
  update revision_attempts set question_count = v_n, total_marks = v_total,
    -- Fewer questions in the bank than asked for: the time shrinks to match.
    deadline_at = case when p_mode in ('timed', 'exam') and v_n < v_count
      then started_at + make_interval(mins => greatest(3, ceil(v_minutes::numeric * v_n / v_count)::int)) else deadline_at end
  where id = v_id;
  return v_id;
end;
$$;
