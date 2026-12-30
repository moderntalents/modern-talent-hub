-- Automatic approval of revision questions, beside the manual approval that is already there.
-- An administrator chooses between the two at any time. It starts on MANUAL, so running this changes nothing by itself.
--
-- Automatic never publishes on a guess. A question that is official, AI-written without a passed second check, a repeat
-- or a near repeat, one a person has already turned down, or one that fails the website's quality checks
-- (lib/revision/auto.ts) stays in the review list with the reasons. No question, approval, result or permission changes.

create table revision_settings (
  id boolean primary key default true check (id),
  approval_mode text not null default 'manual' check (approval_mode in ('manual', 'automatic')),
  changed_by uuid references profiles(id) on delete set null,
  changed_at timestamptz
);
insert into revision_settings default values;
alter table revision_settings enable row level security;
revoke all on revision_settings from public, anon, authenticated, service_role;
grant select, insert, update, delete on revision_settings to service_role;

-- What the automatic check decided: {"version", "at", "result": "approved" | "held", "reasons": [..]}.
-- It counts only for the version it looked at, so an edit needs a new check.
alter table revision_questions add column auto_check jsonb;
alter table revision_review_events drop constraint revision_review_events_action_check;
alter table revision_review_events add constraint revision_review_events_action_check
  check (action in ('created', 'edited', 'approve', 'reject', 'retire', 'reopen', 'auto_approve'));

-- Approved by the automatic check, and not decided by a person since.
create or replace function _revision_is_auto(q revision_questions) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select q.status = 'approved' and q.reviewed_by is null and coalesce(q.auto_check ->> 'result' = 'approved' and (q.auto_check ->> 'version')::int = q.version, false);
$$;

create or replace function revision_approval(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_manager(p_actor);
  return (select jsonb_build_object('mode', s.approval_mode, 'by', p.full_name, 'at', s.changed_at,
      'approved', (select count(*) from revision_questions q where _revision_is_auto(q)),
      'waiting', (select count(*) from revision_questions where status = 'in_review'))
    from revision_settings s left join profiles p on p.id = s.changed_by);
end;
$$;

create or replace function revision_set_approval(p_admin uuid, p_mode text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not revision_is_admin(p_admin) then raise exception 'revision:not_allowed'; end if;
  if coalesce(p_mode, '') not in ('manual', 'automatic') then raise exception 'revision:bad_question'; end if;
  update revision_settings set approval_mode = p_mode, changed_by = p_admin, changed_at = now() where approval_mode <> p_mode;
end;
$$;

-- The waiting questions to look at. p_ids: only these. Without it: everything not looked at yet, or with p_again also
-- those held before, longest ago first. Nothing in manual mode.
create or replace function revision_auto_queue(p_actor uuid, p_ids jsonb, p_again boolean) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_manager(p_actor);
  if (select approval_mode from revision_settings) <> 'automatic' then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(_revision_question_json(x.id) order by x.n), '[]'::jsonb) from (
    select q.id, row_number() over (order by q.auto_check ->> 'at' nulls first, q.created_at, q.id) as n from revision_questions q
    where q.status = 'in_review'
      and (p_ids is null or q.id in (select value::uuid from jsonb_array_elements_text(p_ids)))
      and (p_ids is not null or p_again or q.auto_check is null or (q.auto_check ->> 'version')::int <> q.version)
    order by n limit 300) x);
end;
$$;

-- p_items: [{"id", "version", "reasons": [..]}], at most 100. The reasons are what the website's quality checks found.
-- The checks that need the whole bank are made here, one run at a time, so two copies can't both slip through.
create or replace function revision_auto_decide(p_actor uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_item jsonb; v_q revision_questions%rowtype; v_reasons text[]; v_similar jsonb; v_approved int := 0; v_held int := 0;
begin
  perform _revision_require_manager(p_actor);
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'revision:bad_question'; end if;
  perform pg_advisory_xact_lock(hashtext('revision_auto'));
  -- Held until the end: a switch back to manual waits for this run, and no run starts after it.
  perform 1 from revision_settings where approval_mode = 'automatic' for share;
  if not found then return jsonb_build_object('approved', 0, 'held', 0); end if;
  v_similar := revision_similar(p_actor, (select jsonb_agg(value -> 'id') from jsonb_array_elements(p_items)));

  for v_item in select value from jsonb_array_elements(p_items) loop
    select * into v_q from revision_questions where id = (v_item ->> 'id')::uuid for update;
    -- Edited or decided by a person in the meantime: leave it.
    if not found or v_q.status <> 'in_review' or v_q.version is distinct from (v_item ->> 'version')::int then continue; end if;
    if jsonb_typeof(v_item -> 'reasons') is distinct from 'array' then raise exception 'revision:bad_question'; end if;
    v_reasons := array(select jsonb_array_elements_text(v_item -> 'reasons'));

    if v_q.origin = 'official' then v_reasons := v_reasons || 'official'::text; end if;
    if v_q.origin = 'ai' and v_q.ai_check is null then v_reasons := v_reasons || 'not_checked'::text;
    elsif v_q.origin = 'ai' and (v_q.ai_check ->> 'ok') is distinct from 'true' then v_reasons := v_reasons || 'ai_doubt'::text; end if;
    if exists (select 1 from revision_review_events where question_id = v_q.id and action in ('reject', 'retire', 'reopen')) then
      v_reasons := v_reasons || 'person_decided'::text;
    end if;
    if exists (select 1 from revision_questions where content_hash = v_q.content_hash and id <> v_q.id) then
      v_reasons := v_reasons || 'duplicate'::text;
    elsif exists (select 1 from jsonb_array_elements(v_similar) x where x.value ->> 'for' = v_q.id::text) then
      v_reasons := v_reasons || 'similar'::text;
    end if;

    update revision_questions set auto_check = jsonb_build_object('version', version, 'at', now(),
        'result', case when cardinality(v_reasons) = 0 then 'approved' else 'held' end, 'reasons', to_jsonb(v_reasons)),
      status = case when cardinality(v_reasons) = 0 then 'approved' else status end,
      reviewed_at = case when cardinality(v_reasons) = 0 then now() else reviewed_at end
    where id = v_q.id;
    if cardinality(v_reasons) = 0 then
      insert into revision_review_events (question_id, question_version, actor_id, action, note)
      values (v_q.id, v_q.version, null, 'auto_approve', 'Passed the automatic quality and duplicate checks');
      v_approved := v_approved + 1;
    else
      v_held := v_held + 1;
    end if;
  end loop;
  return jsonb_build_object('approved', v_approved, 'held', v_held);
end;
$$;

-- As in 0038, plus "auto": why the automatic check left it waiting, or that it approved it.
create or replace function _revision_question_json(p_question uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', q.id, 'version', q.version, 'topic_id', q.topic_id, 'topic', t.name, 'subject_id', q.subject_id,
    'subject', s.name, 'grade_code', q.grade_code, 'kind', q.kind, 'difficulty', q.difficulty, 'prompt', q.prompt, 'figure', q.figure,
    'explanation', q.explanation, 'common_mistake', q.common_mistake, 'marks', q.marks, 'exam_style', q.exam_style, 'origin', q.origin,
    'source_note', q.source_note, 'status', q.status, 'ai_check', q.ai_check, 'review_note', q.review_note, 'reviewed_at', q.reviewed_at,
    'created_by', q.created_by,
    'auto', case when _revision_is_auto(q) then jsonb_build_object('result', 'approved', 'reasons', '[]'::jsonb)
                 when q.status = 'in_review' and (q.auto_check ->> 'version')::int = q.version then jsonb_build_object('result', q.auto_check -> 'result', 'reasons', q.auto_check -> 'reasons') end, 'accepted', to_jsonb(k.accepted), 'points', k.marking_points, 'model_answer', k.model_answer,
    'options', (select coalesce(jsonb_agg(jsonb_build_object('text', o.body, 'correct', o.is_correct) order by o.position), '[]'::jsonb)
                from revision_options o where o.question_id = q.id))
  from revision_questions q join revision_topics t on t.id = q.topic_id join subjects s on s.id = q.subject_id
  join revision_answer_keys k on k.question_id = q.id
  where q.id = p_question;
$$;

-- As in 0038, plus the status 'auto_approved': what the automatic check published, for a person to look over.
create or replace function revision_question_list(p_actor uuid, p_status text, p_grade text, p_subject uuid, p_topic uuid, p_origin text,
  p_search text, p_limit int, p_offset int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_like text := '%' || replace(replace(replace(btrim(p_search), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  perform _revision_require_manager(p_actor);
  return (
    with found as (
      select q.id, q.grade_code, q.subject_id, q.topic_id, q.created_at from revision_questions q
      where (p_status is null or q.status = p_status or (p_status = 'auto_approved' and _revision_is_auto(q))) and (p_grade is null or q.grade_code = p_grade)
        and (p_subject is null or q.subject_id = p_subject) and (p_topic is null or q.topic_id = p_topic)
        and (p_origin is null or q.origin = p_origin) and (coalesce(btrim(p_search), '') = '' or q.prompt ilike v_like)
    ), page as (select * from found order by grade_code, subject_id, topic_id, created_at, id limit least(p_limit, 500) offset greatest(p_offset, 0))
    select jsonb_build_object('total', (select count(*) from found),
      'items', (select coalesce(jsonb_agg(_revision_question_json(id) order by grade_code, subject_id, topic_id, created_at, id), '[]'::jsonb) from page)));
end;
$$;

-- As in 0038, plus the settings.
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
  update revision_settings set changed_by = null where changed_by = p_user;
  update revision_ai_jobs set requested_by = null where requested_by = p_user;
end;
$$;

revoke all on function _revision_is_auto(revision_questions) from public, anon, authenticated, service_role;
revoke all on function revision_approval(uuid), revision_set_approval(uuid, text), revision_auto_queue(uuid, jsonb, boolean), revision_auto_decide(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function revision_approval(uuid), revision_set_approval(uuid, text), revision_auto_queue(uuid, jsonb, boolean), revision_auto_decide(uuid, jsonb)
  to service_role;
