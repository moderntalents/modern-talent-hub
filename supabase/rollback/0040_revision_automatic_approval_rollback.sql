-- Undoes 0040_revision_automatic_approval.sql. Run by hand, only if needed, and only after the website is back on the
-- earlier release. Questions the automatic check approved STAY approved, and their record says so.
begin;
update revision_review_events set action = 'approve', note = 'Approved automatically. ' || coalesce(note, '') where action = 'auto_approve';
alter table revision_review_events drop constraint revision_review_events_action_check;
alter table revision_review_events add constraint revision_review_events_action_check
  check (action in ('created', 'edited', 'approve', 'reject', 'retire', 'reopen'));
create or replace function _revision_question_json(p_question uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', q.id, 'version', q.version, 'topic_id', q.topic_id, 'topic', t.name, 'subject_id', q.subject_id,
    'subject', s.name, 'grade_code', q.grade_code, 'kind', q.kind, 'difficulty', q.difficulty, 'prompt', q.prompt, 'figure', q.figure,
    'explanation', q.explanation, 'common_mistake', q.common_mistake, 'marks', q.marks, 'exam_style', q.exam_style, 'origin', q.origin,
    'source_note', q.source_note, 'status', q.status, 'ai_check', q.ai_check, 'review_note', q.review_note, 'reviewed_at', q.reviewed_at,
    'created_by', q.created_by, 'accepted', to_jsonb(k.accepted), 'points', k.marking_points, 'model_answer', k.model_answer,
    'options', (select coalesce(jsonb_agg(jsonb_build_object('text', o.body, 'correct', o.is_correct) order by o.position), '[]'::jsonb)
                from revision_options o where o.question_id = q.id))
  from revision_questions q join revision_topics t on t.id = q.topic_id join subjects s on s.id = q.subject_id
  join revision_answer_keys k on k.question_id = q.id
  where q.id = p_question;
$$;

create or replace function revision_question_list(p_actor uuid, p_status text, p_grade text, p_subject uuid, p_topic uuid, p_origin text,
  p_search text, p_limit int, p_offset int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_like text := '%' || replace(replace(replace(btrim(p_search), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  perform _revision_require_manager(p_actor);
  return (
    with found as (
      select q.id, q.grade_code, q.subject_id, q.topic_id, q.created_at from revision_questions q
      where (p_status is null or q.status = p_status) and (p_grade is null or q.grade_code = p_grade)
        and (p_subject is null or q.subject_id = p_subject) and (p_topic is null or q.topic_id = p_topic)
        and (p_origin is null or q.origin = p_origin) and (coalesce(btrim(p_search), '') = '' or q.prompt ilike v_like)
    ), page as (select * from found order by grade_code, subject_id, topic_id, created_at, id limit least(p_limit, 500) offset greatest(p_offset, 0))
    select jsonb_build_object('total', (select count(*) from found),
      'items', (select coalesce(jsonb_agg(_revision_question_json(id) order by grade_code, subject_id, topic_id, created_at, id), '[]'::jsonb) from page)));
end;
$$;

create or replace function delete_user_revision(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from revision_attempts where student_id = p_user;
  delete from revision_topic_progress where student_id = p_user;
  delete from revision_editors where teacher_id = p_user;
  delete from revision_assignments where student_id = p_user;
  update revision_assignments set assigned_by = null where assigned_by = p_user;
  update revision_questions set created_by = null where created_by = p_user;
  update revision_questions set reviewed_by = null where reviewed_by = p_user;
  update revision_review_events set actor_id = null where actor_id = p_user;
  update revision_assessments set created_by = null where created_by = p_user;
  update revision_attempt_items set marked_by = null where marked_by = p_user;
  update revision_ai_jobs set requested_by = null where requested_by = p_user;
end;
$$;

drop function revision_auto_decide(uuid, jsonb), revision_auto_queue(uuid, jsonb, boolean), revision_set_approval(uuid, text), revision_approval(uuid),
  _revision_is_auto(revision_questions);
alter table revision_questions drop column auto_check;
drop table revision_settings;
commit;
