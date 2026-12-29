-- Modern Talent Hub — School Revision & Practice Centre.
-- Run this file ONCE, before the website version that uses it. Adds NEW objects only; nothing existing is
-- changed, and it does not need 0037.
--
-- Who may do what (all of it enforced here, not only in the app):
--   * Browsers can touch NONE of these tables: no grant and no policy exists. Everything goes through the
--     functions below, which only the server (service role) can run, after it has worked out who is asking.
--   * A student reads only their own tests and results, and is never handed an answer key before the test is
--     submitted. Tests are free: nothing here looks at payments.
--   * Only an ADMINISTRATOR can approve a question written by AI, or one from an official paper. A question a
--     person wrote can also be approved by another teacher who has been given question access.
--   * Changing an approved question sends it back for review, so students only see wording that was approved.
--   * A teacher sees results by name only for students actively enrolled with them. Otherwise: totals only.
--
-- Each test keeps its own copy of the questions, so later edits never change a finished test.
-- Failures are raised as "revision:<reason>" (see lib/revision/rules.ts for the words people see).

-- ------------------------------------------------------------
-- Curriculum: subject + grade -> strand -> sub-strand -> topic -> learning outcomes
-- ------------------------------------------------------------
create table revision_strands (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references subjects(id) on delete restrict,
  grade_code text not null check (education_level_for_grade(grade_code) is not null),
  name text not null check (char_length(name) between 1 and 120),
  order_index int not null default 0,
  unique (subject_id, grade_code, name)
);

create table revision_sub_strands (
  id uuid primary key default gen_random_uuid(),
  strand_id uuid not null references revision_strands(id) on delete restrict,
  name text not null check (char_length(name) between 1 and 120),
  order_index int not null default 0,
  unique (strand_id, name)
);

create table revision_topics (
  id uuid primary key default gen_random_uuid(),
  sub_strand_id uuid not null references revision_sub_strands(id) on delete restrict,
  -- Copies of the strand's subject and grade (a trigger keeps them right), so lists need no joins.
  subject_id uuid not null references subjects(id) on delete restrict,
  grade_code text not null,
  name text not null check (char_length(name) between 1 and 120),
  order_index int not null default 0,
  unique (sub_strand_id, name)
);
create index revision_topics_place_idx on revision_topics (grade_code, subject_id, order_index);

create table revision_outcomes (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references revision_topics(id) on delete cascade,
  description text not null check (char_length(description) between 1 and 300),
  order_index int not null default 0,
  unique (topic_id, description)
);

create or replace function revision_strand_check() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from subjects s where s.id = new.subject_id and s.level = education_level_for_grade(new.grade_code)) then
    raise exception 'revision:grade_mismatch';
  end if;
  return new;
end;
$$;
create trigger trg_revision_strand_check before insert or update on revision_strands
  for each row execute function revision_strand_check();

create or replace function revision_topic_place() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  select st.subject_id, st.grade_code into new.subject_id, new.grade_code
  from revision_sub_strands ss join revision_strands st on st.id = ss.strand_id
  where ss.id = new.sub_strand_id;
  return new;
end;
$$;
create trigger trg_revision_topic_place before insert or update on revision_topics
  for each row execute function revision_topic_place();

-- ------------------------------------------------------------
-- Question bank
-- ------------------------------------------------------------
create table revision_questions (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references revision_topics(id) on delete restrict,
  subject_id uuid not null references subjects(id) on delete restrict,
  grade_code text not null,
  kind text not null check (kind in ('multiple_choice', 'true_false', 'fill_blank', 'short_answer', 'long_answer')),
  difficulty text not null check (difficulty in ('easy', 'intermediate', 'advanced')),
  prompt text not null check (char_length(prompt) between 3 and 4000),
  figure jsonb check (figure is null or jsonb_typeof(figure) = 'object'),
  explanation text not null check (char_length(explanation) between 3 and 4000),
  common_mistake text check (char_length(common_mistake) <= 1000),
  marks int not null check (marks between 1 and 20),
  exam_style boolean not null default false,
  -- ai: written by AI · teacher: written by a person · official: from an authorised past paper
  origin text not null check (origin in ('ai', 'teacher', 'official')),
  -- Official questions only: which paper, and the permission to use it.
  source_note text check (char_length(source_note) <= 500),
  status text not null default 'in_review' check (status in ('in_review', 'approved', 'rejected', 'retired')),
  version int not null default 1,
  ai_check jsonb,
  seed_key text unique,
  content_hash text not null,
  created_by uuid references profiles(id) on delete set null,
  reviewed_by uuid references profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (char_length(review_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (topic_id, content_hash),
  check (origin <> 'official' or coalesce(btrim(source_note), '') <> '')
);
create index revision_questions_live_idx on revision_questions (grade_code, subject_id, topic_id) where status = 'approved';
create index revision_questions_list_idx on revision_questions (status, grade_code, subject_id, created_at desc, id);
create index revision_questions_topic_idx on revision_questions (topic_id, status);
create index revision_questions_hash_idx on revision_questions (content_hash);
create trigger trg_revision_questions_updated_at before update on revision_questions
  for each row execute function set_updated_at();

create table revision_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references revision_questions(id) on delete cascade,
  position smallint not null check (position between 1 and 4),
  body text not null check (char_length(body) between 1 and 500),
  is_correct boolean not null default false,
  unique (question_id, position)
);
-- Exactly one correct option is checked when a question is saved; this stops a second one ever existing.
create unique index revision_options_one_correct on revision_options (question_id) where is_correct;

create table revision_answer_keys (
  question_id uuid primary key references revision_questions(id) on delete cascade,
  accepted text[] not null default '{}',             -- fill in the blank: every answer that counts as right
  marking_points jsonb not null default '[]'::jsonb, -- written answers: [{"text","keywords":[..],"marks"}]
  model_answer text check (char_length(model_answer) <= 4000)
);

create table revision_review_events (
  id bigint generated always as identity primary key,
  question_id uuid not null references revision_questions(id) on delete cascade,
  question_version int not null,
  actor_id uuid references profiles(id) on delete set null,
  action text not null check (action in ('created', 'edited', 'approve', 'reject', 'retire', 'reopen')),
  note text,
  created_at timestamptz not null default now()
);
create index revision_review_events_question_idx on revision_review_events (question_id, id desc);

-- Teachers an administrator has allowed to manage questions.
create table revision_editors (
  teacher_id uuid primary key references profiles(id) on delete cascade,
  granted_by uuid references profiles(id) on delete set null,
  granted_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- Papers and set assessments
-- ------------------------------------------------------------
create table revision_assessments (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 150),
  kind text not null check (kind in ('topic_test', 'practice_paper', 'mock_exam', 'past_paper')),
  subject_id uuid not null references subjects(id) on delete restrict,
  grade_code text not null,
  duration_minutes int check (duration_minutes between 1 and 240),
  instructions text check (char_length(instructions) <= 2000),
  permission_note text check (char_length(permission_note) <= 500),
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'past_paper' or coalesce(btrim(permission_note), '') <> '')
);
create index revision_assessments_place_idx on revision_assessments (status, grade_code, subject_id);
create index revision_assessments_author_idx on revision_assessments (created_by);
create trigger trg_revision_assessments_updated_at before update on revision_assessments
  for each row execute function set_updated_at();

create table revision_assessment_questions (
  assessment_id uuid not null references revision_assessments(id) on delete cascade,
  question_id uuid not null references revision_questions(id) on delete cascade,
  position int not null,
  primary key (assessment_id, question_id),
  unique (assessment_id, position)
);
create index revision_assessment_questions_q_idx on revision_assessment_questions (question_id);

-- A paper set for one student, by their own teacher or an administrator. It works whether or not the paper is
-- published to the whole grade, so a teacher can give an exam to their own students only.
create table revision_assignments (
  assessment_id uuid not null references revision_assessments(id) on delete cascade,
  student_id uuid not null references profiles(id) on delete cascade,
  assigned_by uuid references profiles(id) on delete set null,
  due_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (assessment_id, student_id)
);
create index revision_assignments_student_idx on revision_assignments (student_id);
create index revision_assignments_by_idx on revision_assignments (assigned_by);

-- ------------------------------------------------------------
-- Tests taken by students, their answers and results
-- ------------------------------------------------------------
create table revision_attempts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references profiles(id) on delete cascade,
  -- Made by the browser once per "Start" tap: a double tap or a retry gives back the same test.
  request_id uuid not null,
  mode text not null check (mode in ('quick', 'topic', 'random', 'timed', 'exam', 'weak', 'assessment')),
  title text not null,
  grade_code text not null,
  subject_id uuid references subjects(id) on delete restrict,
  topic_id uuid references revision_topics(id) on delete set null,
  assessment_id uuid references revision_assessments(id) on delete set null,
  -- in_progress: can be answered · marking: closed, being marked · submitted: results are ready
  status text not null default 'in_progress' check (status in ('in_progress', 'marking', 'submitted')),
  started_at timestamptz not null default now(),
  deadline_at timestamptz,
  submitted_at timestamptz,
  auto_submitted boolean not null default false,
  seconds_taken int,
  question_count int not null default 0,
  total_marks int not null default 0,
  marks_obtained numeric(7,2),
  correct_count int,
  partial_count int,
  incorrect_count int,
  unanswered_count int,
  review_count int not null default 0,
  unique (student_id, request_id)
);
create index revision_attempts_student_idx on revision_attempts (student_id, status, started_at desc);
create index revision_attempts_subject_idx on revision_attempts (subject_id);
create index revision_attempts_assessment_idx on revision_attempts (assessment_id);

create table revision_attempt_items (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references revision_attempts(id) on delete cascade,
  student_id uuid not null references profiles(id) on delete cascade,
  position int not null,
  question_id uuid references revision_questions(id) on delete set null,
  topic_id uuid references revision_topics(id) on delete set null,
  marks int not null,
  question jsonb not null,    -- what the student may see during the test
  answer_key jsonb not null,  -- never leaves the database until the test is closed
  response jsonb,
  answered_at timestamptz,
  outcome text check (outcome in ('correct', 'partial', 'incorrect', 'unanswered')),
  marks_awarded numeric(6,2) check (marks_awarded >= 0 and marks_awarded <= marks),
  first_marks numeric(6,2),   -- what the computer gave, kept when a person changes the marks
  feedback text check (char_length(feedback) <= 2000),
  needs_review boolean not null default false,
  marked_by uuid references profiles(id) on delete set null,
  marked_at timestamptz,
  unique (attempt_id, position)
);
create index revision_items_student_topic_idx on revision_attempt_items (student_id, topic_id);
create index revision_items_student_question_idx on revision_attempt_items (student_id, question_id);
create index revision_items_topic_idx on revision_attempt_items (topic_id) where outcome is not null;
create index revision_items_question_idx on revision_attempt_items (question_id) where outcome is not null;
create index revision_items_review_idx on revision_attempt_items (marked_at, id) where needs_review;
create index revision_items_picture_idx on revision_attempt_items ((question #>> '{figure,path}')) where question #>> '{figure,path}' is not null;

-- One row per student and topic, worked out again from their last 10 answers after every test.
create table revision_topic_progress (
  student_id uuid not null references profiles(id) on delete cascade,
  topic_id uuid not null references revision_topics(id) on delete cascade,
  answered int not null,
  recent_percent int not null check (recent_percent between 0 and 100),
  level text not null check (level in ('mastered', 'learning', 'revise')),
  updated_at timestamptz not null default now(),
  primary key (student_id, topic_id)
);
create index revision_progress_topic_idx on revision_topic_progress (topic_id);

-- Requests to the AI question writer (switched off unless the website has a key). For the monthly limit.
create table revision_ai_jobs (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid references profiles(id) on delete set null,
  topic_id uuid references revision_topics(id) on delete set null,
  question_count int not null check (question_count between 1 and 20),
  status text not null default 'running' check (status in ('running', 'done', 'failed')),
  added int not null default 0,
  model text,
  input_tokens int,
  output_tokens int,
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index revision_ai_jobs_created_idx on revision_ai_jobs (created_at);

-- ------------------------------------------------------------
-- Who is who
-- ------------------------------------------------------------
create or replace function revision_is_admin(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from profiles where id = p_user and role = 'admin');
$$;

create or replace function revision_is_teacher(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from profiles p join teacher_profiles t on t.profile_id = p.id
    where p.id = p_user and p.role = 'teacher' and t.approved
  ) and age_cleared(p_user);
$$;

create or replace function revision_can_manage(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select revision_is_admin(p_user)
      or (revision_is_teacher(p_user) and exists (select 1 from revision_editors where teacher_id = p_user));
$$;

-- Is this student actively enrolled in this teacher's own activity or lesson right now?
create or replace function revision_teaches(p_teacher uuid, p_student uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select revision_is_teacher(p_teacher) and age_cleared(p_student) and exists (
    select 1 from subscriptions s
    left join activities a on a.id = s.activity_id
    left join lessons l on l.id = s.lesson_id
    where s.teacher_id = p_teacher and s.student_id = p_student
      and coalesce(a.teacher_id, l.teacher_id) = p_teacher
      and s.status = 'active'
      and (s.current_period_end is null or s.current_period_end > now())
  );
$$;

create or replace function _revision_require_student(p_user uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from profiles where id = p_user and role = 'student') or not age_cleared(p_user) then
    raise exception 'revision:not_allowed';
  end if;
end;
$$;

create or replace function _revision_require_manager(p_user uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not revision_can_manage(p_user) then raise exception 'revision:not_allowed'; end if;
end;
$$;

create or replace function revision_set_editor(p_admin uuid, p_teacher uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not revision_is_admin(p_admin) then raise exception 'revision:not_allowed'; end if;
  if p_on then
    if not revision_is_teacher(p_teacher) then raise exception 'revision:not_teacher'; end if;
    insert into revision_editors (teacher_id, granted_by) values (p_teacher, p_admin) on conflict do nothing;
  else
    delete from revision_editors where teacher_id = p_teacher;
  end if;
end;
$$;

-- ------------------------------------------------------------
-- Curriculum and questions: writing
-- ------------------------------------------------------------
create or replace function _revision_topic(p_subject uuid, p_grade text, p_strand text, p_sub text, p_topic text, p_outcomes jsonb)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_strand uuid; v_sub uuid; v_topic uuid;
begin
  if coalesce(btrim(p_strand), '') = '' or coalesce(btrim(p_sub), '') = '' or coalesce(btrim(p_topic), '') = '' then
    raise exception 'revision:topic_names';
  end if;
  insert into revision_strands (subject_id, grade_code, name, order_index)
  values (p_subject, p_grade, btrim(p_strand),
          (select count(*) + 1 from revision_strands where subject_id = p_subject and grade_code = p_grade))
  on conflict (subject_id, grade_code, name) do update set name = excluded.name returning id into v_strand;
  insert into revision_sub_strands (strand_id, name, order_index)
  values (v_strand, btrim(p_sub), (select count(*) + 1 from revision_sub_strands where strand_id = v_strand))
  on conflict (strand_id, name) do update set name = excluded.name returning id into v_sub;
  insert into revision_topics (sub_strand_id, subject_id, grade_code, name, order_index)
  values (v_sub, p_subject, p_grade, btrim(p_topic),
          (select count(*) + 1 from revision_topics where subject_id = p_subject and grade_code = p_grade))
  on conflict (sub_strand_id, name) do update set name = excluded.name returning id into v_topic;
  insert into revision_outcomes (topic_id, description, order_index)
  select v_topic, btrim(o.value), o.ordinality from jsonb_array_elements_text(coalesce(p_outcomes, '[]'::jsonb)) with ordinality o
  where btrim(o.value) <> ''
  on conflict (topic_id, description) do nothing;
  return v_topic;
end;
$$;

create or replace function revision_save_topic(p_actor uuid, p_subject uuid, p_grade text, p_strand text, p_sub_strand text, p_topic text, p_outcomes jsonb)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_manager(p_actor);
  return _revision_topic(p_subject, p_grade, p_strand, p_sub_strand, p_topic, p_outcomes);
end;
$$;

-- The same question typed again gives the same code: capitals, extra spaces, the last full stop or question mark, and
-- the order of the answers make no difference. Signs inside the question do (7 + 5 is not 7 - 5).
create or replace function _revision_plain(p_text text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select lower(regexp_replace(regexp_replace(btrim(coalesce(p_text, '')), '\s+', ' ', 'g'), '[\s.?!:]+$', ''));
$$;
create or replace function _revision_hash(p_prompt text, p_options jsonb, p_figure text, p_accepted text[]) returns text
language sql immutable set search_path = public, pg_temp as $$
  select md5(jsonb_build_array(_revision_plain(p_prompt),
    (select jsonb_agg(x order by x) from (select _revision_plain(o.value ->> 'text') || case when (o.value ->> 'correct')::boolean then ' *' else '' end as x
       from jsonb_array_elements(p_options) o) y),
    coalesce(p_figure, ''),
    (select jsonb_agg(x order by x) from (select distinct _revision_plain(a) as x from unnest(p_accepted) a) z))::text);
$$;

-- Writes a question with its options and answer key, after checking it is complete. Always ends "in review".
create or replace function _revision_write_question(p_id uuid, p_topic uuid, p_data jsonb, p_origin text, p_actor uuid, p_seed_key text)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid := p_id;
  v_version int;
  v_kind text := p_data ->> 'kind';
  v_topic revision_topics%rowtype;
  v_options jsonb := coalesce(nullif(p_data -> 'options', 'null'::jsonb), '[]'::jsonb);
  v_points jsonb := coalesce(nullif(p_data -> 'points', 'null'::jsonb), '[]'::jsonb);
  v_accepted text[];
  v_marks int := coalesce((p_data ->> 'marks')::int, 1);
  v_hash text;
begin
  select * into v_topic from revision_topics where id = p_topic;
  if not found then raise exception 'revision:topic_missing'; end if;
  if jsonb_typeof(v_options) <> 'array' or jsonb_typeof(v_points) <> 'array' then raise exception 'revision:bad_question'; end if;

  select coalesce(array_agg(btrim(a.value)), '{}') into v_accepted
  from jsonb_array_elements_text(coalesce(nullif(p_data -> 'accepted', 'null'::jsonb), '[]'::jsonb)) a where btrim(a.value) <> '';

  if v_kind in ('multiple_choice', 'true_false') then
    if jsonb_array_length(v_options) <> (case v_kind when 'multiple_choice' then 4 else 2 end) then
      raise exception 'revision:option_count';
    end if;
    if (select count(*) from jsonb_array_elements(v_options) o where (o.value ->> 'correct')::boolean) <> 1 then
      raise exception 'revision:one_correct';
    end if;
    if (select count(distinct btrim(o.value ->> 'text')) from jsonb_array_elements(v_options) o where btrim(coalesce(o.value ->> 'text', '')) <> '')
       <> jsonb_array_length(v_options) then
      raise exception 'revision:option_text';
    end if;
  elsif v_kind = 'fill_blank' then
    if cardinality(v_accepted) = 0 then raise exception 'revision:no_answer'; end if;
  elsif v_kind in ('short_answer', 'long_answer') then
    if jsonb_array_length(v_points) = 0 or exists (
      select 1 from jsonb_array_elements(v_points) p
      where btrim(coalesce(p.value ->> 'text', '')) = '' or coalesce((p.value ->> 'marks')::int, 0) < 1
         or jsonb_typeof(p.value -> 'keywords') is distinct from 'array' or jsonb_array_length(p.value -> 'keywords') = 0
    ) then
      raise exception 'revision:marking_points';
    end if;
    if (select sum((p.value ->> 'marks')::int) from jsonb_array_elements(v_points) p) <> v_marks then
      raise exception 'revision:marks_total';
    end if;
  else
    raise exception 'revision:bad_question';
  end if;

  v_hash := _revision_hash(p_data ->> 'prompt', v_options, p_data ->> 'figure', v_accepted);
  -- Looked for in the whole subject and grade, not only this topic.
  if exists (select 1 from revision_questions where content_hash = v_hash and subject_id = v_topic.subject_id and grade_code = v_topic.grade_code
             and id is distinct from p_id) then
    raise exception 'revision:duplicate';
  end if;

  if v_id is null then
    insert into revision_questions
      (topic_id, subject_id, grade_code, kind, difficulty, prompt, figure, explanation, common_mistake, marks, exam_style,
       origin, source_note, ai_check, seed_key, content_hash, created_by)
    values
      (p_topic, v_topic.subject_id, v_topic.grade_code, v_kind, p_data ->> 'difficulty', btrim(p_data ->> 'prompt'),
       nullif(p_data -> 'figure', 'null'::jsonb), btrim(p_data ->> 'explanation'), nullif(btrim(p_data ->> 'common_mistake'), ''),
       v_marks, coalesce((p_data ->> 'exam_style')::boolean, false), p_origin, nullif(btrim(p_data ->> 'source_note'), ''),
       nullif(p_data -> 'ai_check', 'null'::jsonb), p_seed_key, v_hash, p_actor)
    returning id, version into v_id, v_version;
  else
    update revision_questions set
      topic_id = p_topic, subject_id = v_topic.subject_id, grade_code = v_topic.grade_code, kind = v_kind,
      difficulty = p_data ->> 'difficulty', prompt = btrim(p_data ->> 'prompt'), figure = nullif(p_data -> 'figure', 'null'::jsonb),
      explanation = btrim(p_data ->> 'explanation'), common_mistake = nullif(btrim(p_data ->> 'common_mistake'), ''),
      marks = v_marks, exam_style = coalesce((p_data ->> 'exam_style')::boolean, false), origin = p_origin,
      source_note = nullif(btrim(p_data ->> 'source_note'), ''), content_hash = v_hash,
      status = 'in_review', reviewed_by = null, reviewed_at = null, review_note = null, ai_check = null, version = version + 1
    where id = v_id returning version into v_version;
    delete from revision_options where question_id = v_id;
    delete from revision_answer_keys where question_id = v_id;
  end if;

  insert into revision_options (question_id, position, body, is_correct)
  select v_id, o.ordinality, btrim(o.value ->> 'text'), coalesce((o.value ->> 'correct')::boolean, false)
  from jsonb_array_elements(v_options) with ordinality o
  where v_kind in ('multiple_choice', 'true_false');
  insert into revision_answer_keys (question_id, accepted, marking_points, model_answer)
  values (v_id,
          case when v_kind = 'fill_blank' then v_accepted else '{}' end,
          case when v_kind in ('short_answer', 'long_answer') then v_points else '[]'::jsonb end,
          nullif(btrim(p_data ->> 'model_answer'), ''));
  insert into revision_review_events (question_id, question_version, actor_id, action)
  values (v_id, v_version, p_actor, case when p_id is null then 'created' else 'edited' end);
  return v_id;
end;
$$;

-- The words that make two questions alike: the question and its right answer, without a long quoted reading passage
-- (many questions can share one).
create or replace function _revision_words(p_text text) returns text[]
language sql immutable set search_path = public, pg_temp as $$
  select coalesce(array_agg(distinct w), '{}') from regexp_split_to_table(lower(regexp_replace(p_text, '"[^"]{60,}"', ' ', 'g')), '[^[:alnum:]]+') w where w <> '';
$$;

-- For the reviewer: other questions of the same subject and grade that share at least 7 in 10 of their words.
-- Only a warning. Exact copies never get this far.
create or replace function revision_similar(p_actor uuid, p_ids jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_manager(p_actor);
  if jsonb_typeof(p_ids) <> 'array' or jsonb_array_length(p_ids) > 100 then raise exception 'revision:bad_question'; end if;
  return (
    with asked as materialized (select id, subject_id, grade_code from revision_questions where id in (select value::uuid from jsonb_array_elements_text(p_ids))),
    bank as materialized (
      select q.id, q.subject_id, q.grade_code, q.prompt, q.status, t.name as topic,
             _revision_words(q.prompt || ' ' || coalesce((select o.body from revision_options o where o.question_id = q.id and o.is_correct), k.accepted[1], '')) as words
      from revision_questions q join revision_topics t on t.id = q.topic_id join revision_answer_keys k on k.question_id = q.id
      where q.status <> 'rejected' and (q.subject_id, q.grade_code) in (select subject_id, grade_code from asked)
         or q.id in (select id from asked)
    )
    select coalesce(jsonb_agg(jsonb_build_object('for', m.id, 'id', b.id, 'prompt', b.prompt, 'topic', b.topic, 'status', b.status) order by m.id, b.id), '[]'::jsonb)
    from asked a join bank m on m.id = a.id
    join bank b on b.id <> m.id and b.subject_id = m.subject_id and b.grade_code = m.grade_code and b.status <> 'rejected'
    cross join lateral (select count(*) as same from (select unnest(m.words) intersect select unnest(b.words)) x) c
    where c.same >= 0.7 * (cardinality(m.words) + cardinality(b.words) - c.same) and c.same > 0);
end;
$$;

create or replace function revision_save_question(p_actor uuid, p_id uuid, p_version int, p_topic uuid, p_data jsonb)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old revision_questions%rowtype;
  v_origin text := case when p_data ->> 'origin' = 'official' then 'official' else 'teacher' end;
begin
  perform _revision_require_manager(p_actor);
  if p_id is not null then
    select * into v_old from revision_questions where id = p_id for update;
    if not found then raise exception 'revision:not_found'; end if;
    if v_old.version is distinct from p_version then raise exception 'revision:changed'; end if;
    if v_old.origin = 'ai' then v_origin := 'ai'; end if; -- once AI-written, always labelled and approved as such
  end if;
  if (v_origin = 'official' or v_old.origin = 'official') and not revision_is_admin(p_actor) then
    raise exception 'revision:admin_only';
  end if;
  if v_origin = 'official' and coalesce(btrim(p_data ->> 'source_note'), '') = '' then raise exception 'revision:permission_needed'; end if;
  return _revision_write_question(p_id, p_topic, p_data, v_origin, p_actor, null);
end;
$$;

-- Adds many AI-written questions to the review queue (the starter set, or the AI question writer). Anything
-- already in the bank is skipped, so running it again is safe. Nothing here is ever approved.
create or replace function revision_import_questions(p_admin uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_item jsonb; v_subject uuid; v_topic uuid; v_added int := 0; v_skipped int := 0;
begin
  if not revision_is_admin(p_admin) then raise exception 'revision:not_allowed'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 then raise exception 'revision:bad_question'; end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if v_item ->> 'key' is not null and exists (select 1 from revision_questions where seed_key = v_item ->> 'key') then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    v_topic := (v_item ->> 'topic_id')::uuid;
    if v_topic is null then
      select id into v_subject from subjects
      where name = v_item ->> 'subject' and level = education_level_for_grade(v_item ->> 'grade');
      if v_subject is null then v_skipped := v_skipped + 1; continue; end if;
      v_topic := _revision_topic(v_subject, v_item ->> 'grade', v_item ->> 'strand', v_item ->> 'sub_strand', v_item ->> 'topic', v_item -> 'outcomes');
    end if;
    begin
      perform _revision_write_question(null, v_topic, v_item, 'ai', p_admin, v_item ->> 'key');
      v_added := v_added + 1;
    exception when raise_exception then
      if sqlerrm <> 'revision:duplicate' then raise; end if;
      v_skipped := v_skipped + 1;
    end;
  end loop;
  return jsonb_build_object('added', v_added, 'skipped', v_skipped);
end;
$$;

-- p_items: [{"id","version"}]. The version is the one the reviewer was looking at: if the question has been
-- edited since, nothing is approved.
create or replace function revision_review_questions(p_actor uuid, p_items jsonb, p_action text, p_note text) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_item jsonb; v_q revision_questions%rowtype; v_done int := 0; v_admin boolean := revision_is_admin(p_actor);
begin
  perform _revision_require_manager(p_actor);
  if p_action not in ('approve', 'reject', 'retire', 'reopen') then raise exception 'revision:bad_question'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'revision:bad_question'; end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    select * into v_q from revision_questions where id = (v_item ->> 'id')::uuid for update;
    if not found then raise exception 'revision:not_found'; end if;
    if v_q.version is distinct from (v_item ->> 'version')::int then raise exception 'revision:changed'; end if;
    if not v_admin and v_q.origin <> 'teacher' then raise exception 'revision:admin_only'; end if;
    -- AI-written and official questions are read and approved one by one, never as a batch.
    if p_action = 'approve' and v_q.origin <> 'teacher' and jsonb_array_length(p_items) > 1 then raise exception 'revision:one_at_a_time'; end if;
    if not v_admin and p_action = 'approve' and v_q.created_by = p_actor then raise exception 'revision:own_question'; end if;
    update revision_questions set
      status = case p_action when 'approve' then 'approved' when 'reject' then 'rejected' when 'retire' then 'retired' else 'in_review' end,
      reviewed_by = p_actor, reviewed_at = now(), review_note = nullif(btrim(p_note), '')
    where id = v_q.id;
    insert into revision_review_events (question_id, question_version, actor_id, action, note)
    values (v_q.id, v_q.version, p_actor, p_action, nullif(btrim(p_note), ''));
    v_done := v_done + 1;
  end loop;
  return v_done;
end;
$$;

-- ------------------------------------------------------------
-- Carrying decisions from the practice site to this one
-- ------------------------------------------------------------
-- An administrator approves the starter questions on the practice site. Those decisions ship with the app
-- (lib/revision/starter/decisions.json) and can be repeated here, so nobody has to read 468 questions twice.

-- Everything a reviewer sees, as one short code. content_hash is not enough for this: it leaves out the explanation,
-- the marks and the marking guide.
create or replace function _revision_fingerprint(p_question uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select encode(sha256(convert_to(jsonb_build_object(
    'subject', s.name, 'grade', q.grade_code, 'strand', st.name, 'sub_strand', ss.name, 'topic', t.name,
    'kind', q.kind, 'difficulty', q.difficulty, 'prompt', q.prompt, 'figure', q.figure, 'explanation', q.explanation,
    'common_mistake', q.common_mistake, 'marks', q.marks, 'exam_style', q.exam_style,
    'accepted', to_jsonb(k.accepted), 'points', k.marking_points, 'model_answer', k.model_answer,
    'options', (select jsonb_agg(jsonb_build_array(o.body, o.is_correct) order by o.position) from revision_options o where o.question_id = q.id)
  )::text, 'UTF8')), 'hex')
  from revision_questions q join revision_topics t on t.id = q.topic_id join revision_sub_strands ss on ss.id = t.sub_strand_id
  join revision_strands st on st.id = ss.strand_id join subjects s on s.id = q.subject_id join revision_answer_keys k on k.question_id = q.id
  where q.id = p_question;
$$;

-- What goes into decisions.json. Run by hand on the practice database; the app never calls it.
create or replace function _revision_decisions() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('key', q.seed_key, 'decision', q.status, 'fingerprint', _revision_fingerprint(q.id),
    'at', to_char(q.reviewed_at at time zone 'Africa/Nairobi', 'YYYY-MM-DD'), 'by', coalesce(p.full_name, 'an administrator'), 'note', q.review_note) order by q.seed_key), '[]'::jsonb)
  from revision_questions q left join profiles p on p.id = q.reviewed_by
  where q.seed_key is not null and q.origin = 'ai' and q.status in ('approved', 'rejected');
$$;

-- p_apply false only looks. A decision is repeated only for a question still waiting here whose every word is the same;
-- a decision already made on this site is never changed.
create or replace function revision_carry_decisions(p_admin uuid, p_items jsonb, p_apply boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_item jsonb; v_q revision_questions%rowtype; v_state text; v_done int := 0; v_out jsonb := '[]'::jsonb;
begin
  if not revision_is_admin(p_admin) then raise exception 'revision:not_allowed'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 1000 then raise exception 'revision:bad_question'; end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if coalesce(v_item ->> 'decision', '') not in ('approved', 'rejected') or coalesce(v_item ->> 'fingerprint', '') = '' then
      raise exception 'revision:bad_question';
    end if;
    if p_apply then
      select * into v_q from revision_questions where seed_key = v_item ->> 'key' and origin = 'ai' for update;
    else
      select * into v_q from revision_questions where seed_key = v_item ->> 'key' and origin = 'ai';
    end if;
    v_state := case when v_q.id is null then 'missing' when v_q.status <> 'in_review' then 'decided'
                    when _revision_fingerprint(v_q.id) is distinct from v_item ->> 'fingerprint' then 'different' else 'ready' end;
    if v_state = 'ready' and p_apply then
      update revision_questions set status = v_item ->> 'decision', reviewed_by = p_admin, reviewed_at = now(), review_note = nullif(btrim(v_item ->> 'note'), '')
      where id = v_q.id;
      insert into revision_review_events (question_id, question_version, actor_id, action, note)
      values (v_q.id, v_q.version, p_admin, case v_item ->> 'decision' when 'approved' then 'approve' else 'reject' end,
              'Carried over from the practice site, where ' || coalesce(v_item ->> 'by', 'an administrator') || ' approved it on ' || coalesce(v_item ->> 'at', 'an earlier day'));
      v_done := v_done + 1;
      v_state := 'decided';
    end if;
    v_out := v_out || jsonb_build_object('key', v_item ->> 'key', 'decision', v_item ->> 'decision', 'state', v_state, 'id', v_q.id, 'prompt', v_q.prompt, 'grade_code', v_q.grade_code,
      'subject', (select name from subjects where id = v_q.subject_id), 'topic', (select name from revision_topics where id = v_q.topic_id));
  end loop;
  return jsonb_build_object('done', v_done, 'items', v_out);
end;
$$;

-- ------------------------------------------------------------
-- Papers and set assessments: writing
-- ------------------------------------------------------------
create or replace function revision_save_assessment(p_actor uuid, p_id uuid, p_data jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid := p_id; v_old revision_assessments%rowtype; v_admin boolean := revision_is_admin(p_actor);
  v_subject uuid := (p_data ->> 'subject_id')::uuid; v_grade text := p_data ->> 'grade_code';
  v_questions jsonb := coalesce(p_data -> 'question_ids', '[]'::jsonb);
begin
  perform _revision_require_manager(p_actor);
  if p_data ->> 'kind' = 'past_paper' then
    if not v_admin then raise exception 'revision:admin_only'; end if;
    if coalesce(btrim(p_data ->> 'permission_note'), '') = '' then raise exception 'revision:permission_needed'; end if;
  end if;
  if jsonb_typeof(v_questions) <> 'array' or jsonb_array_length(v_questions) not between 1 and 100 then raise exception 'revision:no_questions'; end if;
  if (select count(*) from revision_questions q where q.status = 'approved' and q.subject_id = v_subject and q.grade_code = v_grade
        and q.id in (select value::uuid from jsonb_array_elements_text(v_questions))) <> jsonb_array_length(v_questions) then
    raise exception 'revision:unapproved_questions';
  end if;
  if v_id is null then
    insert into revision_assessments (title, kind, subject_id, grade_code, duration_minutes, instructions, permission_note, created_by)
    values (btrim(p_data ->> 'title'), p_data ->> 'kind', v_subject, v_grade, (p_data ->> 'duration_minutes')::int,
            nullif(btrim(p_data ->> 'instructions'), ''), nullif(btrim(p_data ->> 'permission_note'), ''), p_actor)
    returning id into v_id;
  else
    select * into v_old from revision_assessments where id = p_id for update;
    if not found then raise exception 'revision:not_found'; end if;
    if not v_admin and (v_old.created_by is distinct from p_actor or v_old.kind = 'past_paper') then raise exception 'revision:not_allowed'; end if;
    update revision_assessments set title = btrim(p_data ->> 'title'), kind = p_data ->> 'kind', subject_id = v_subject, grade_code = v_grade,
      duration_minutes = (p_data ->> 'duration_minutes')::int, instructions = nullif(btrim(p_data ->> 'instructions'), ''),
      permission_note = nullif(btrim(p_data ->> 'permission_note'), '')
    where id = p_id;
    delete from revision_assessment_questions where assessment_id = p_id;
  end if;
  insert into revision_assessment_questions (assessment_id, question_id, position)
  select v_id, q.value::uuid, q.ordinality from jsonb_array_elements_text(v_questions) with ordinality q;
  return v_id;
end;
$$;

create or replace function revision_publish_assessment(p_actor uuid, p_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_old revision_assessments%rowtype;
begin
  perform _revision_require_manager(p_actor);
  select * into v_old from revision_assessments where id = p_id for update;
  if not found then raise exception 'revision:not_found'; end if;
  if not revision_is_admin(p_actor) and (v_old.created_by is distinct from p_actor or v_old.kind = 'past_paper') then
    raise exception 'revision:not_allowed';
  end if;
  update revision_assessments set status = case when p_on then 'published' else 'draft' end where id = p_id;
end;
$$;

-- Sets a paper for chosen students, or changes the date for ones who already have it. A teacher may choose only students
-- enrolled with them now, and only their own papers or published ones. Returns how many students have it from this call.
create or replace function revision_assign(p_actor uuid, p_assessment uuid, p_students jsonb, p_due timestamptz) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_paper revision_assessments%rowtype; v_admin boolean := revision_is_admin(p_actor); v_n int; v_ids uuid[];
begin
  perform _revision_require_manager(p_actor);
  select * into v_paper from revision_assessments where id = p_assessment;
  if not found then raise exception 'revision:not_found'; end if;
  if not v_admin and v_paper.status <> 'published' and v_paper.created_by is distinct from p_actor then raise exception 'revision:not_allowed'; end if;
  select array_agg(distinct value::uuid) into v_ids from jsonb_array_elements_text(p_students);
  if coalesce(cardinality(v_ids), 0) not between 1 and 300 then raise exception 'revision:no_students'; end if;
  if p_due is not null and p_due <= now() then raise exception 'revision:bad_date'; end if;
  if not exists (select 1 from revision_assessment_questions aq join revision_questions q on q.id = aq.question_id and q.status = 'approved'
                 where aq.assessment_id = p_assessment) then raise exception 'revision:no_questions'; end if;
  if exists (select 1 from unnest(v_ids) x(id) where not (revision_teaches(p_actor, x.id) or (v_admin and age_cleared(x.id)
             and exists (select 1 from profiles p where p.id = x.id and p.role = 'student')))) then
    raise exception 'revision:not_your_student';
  end if;
  insert into revision_assignments (assessment_id, student_id, assigned_by, due_at)
  select p_assessment, x.id, p_actor, p_due from unnest(v_ids) x(id)
  -- Someone else's choice of date for the same student stands, unless an administrator changes it.
  on conflict (assessment_id, student_id) do update set due_at = excluded.due_at, assigned_by = excluded.assigned_by
    where revision_assignments.assigned_by is not distinct from p_actor or revision_assignments.assigned_by is null or v_admin;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

create or replace function revision_unassign(p_actor uuid, p_assessment uuid, p_student uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_manager(p_actor);
  delete from revision_assignments where assessment_id = p_assessment and student_id = p_student
    and (assigned_by = p_actor or revision_is_admin(p_actor));
  if not found then raise exception 'revision:not_found'; end if;
end;
$$;

-- The students this person may set the paper for, and how those who have it are doing. The result is the first test
-- handed in after it was set: the answers are shown after that, so a later try says less.
create or replace function revision_assignment_list(p_actor uuid, p_assessment uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_paper revision_assessments%rowtype; v_admin boolean := revision_is_admin(p_actor);
begin
  perform _revision_require_manager(p_actor);
  select * into v_paper from revision_assessments where id = p_assessment;
  if not found or (not v_admin and v_paper.status <> 'published' and v_paper.created_by is distinct from p_actor) then return null; end if;
  return jsonb_build_object('title', v_paper.title, 'grade_code', v_paper.grade_code, 'published', v_paper.status = 'published', 'students', (
    select coalesce(jsonb_agg(to_jsonb(r) order by (r.assigned_at is null), (r.grade_code is distinct from v_paper.grade_code), lower(r.name), r.id), '[]'::jsonb) from (
      select p.id, p.full_name as name, sp.grade_code, g.created_at as assigned_at, g.due_at,
             (v_admin or g.assigned_by is not distinct from p_actor or g.assigned_by is null) as can_change,
             f.id as attempt_id, f.submitted_at as done_at, coalesce(g.due_at < coalesce(f.submitted_at, now()), false) as late, round(100 * f.marks_obtained / nullif(f.total_marks, 0))::int as percent
      from profiles p
      left join student_profiles sp on sp.profile_id = p.id
      left join revision_assignments g on g.assessment_id = p_assessment and g.student_id = p.id
      left join lateral (select a.id, a.submitted_at, a.marks_obtained, a.total_marks from revision_attempts a
        where a.student_id = p.id and a.assessment_id = p_assessment and a.status = 'submitted' and a.started_at >= g.created_at
        order by a.submitted_at limit 1) f on true
      where p.role = 'student' and case when v_admin then age_cleared(p.id) and (g.student_id is not null or sp.grade_code = v_paper.grade_code)
        else p.id in (select student_id from subscriptions where teacher_id = p_actor) and revision_teaches(p_actor, p.id) end
      order by (g.created_at is null), (sp.grade_code is distinct from v_paper.grade_code), lower(p.full_name), p.id limit 300) r));
end;
$$;

-- What a student has been set. Finished ones drop off after two weeks.
create or replace function revision_my_assignments(p_student uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_student(p_student);
  return (select coalesce(jsonb_agg(to_jsonb(r) order by (r.done_at is not null), r.due_at nulls last, r.title, r.id), '[]'::jsonb) from (
    select a.id, a.title, s.name as subject, a.duration_minutes as minutes, q.n as questions, q.marks, g.due_at, b.full_name as set_by,
           f.id as attempt_id, f.submitted_at as done_at, coalesce(g.due_at < coalesce(f.submitted_at, now()), false) as late,
           (select t.id from revision_attempts t where t.student_id = p_student and t.assessment_id = a.id and t.status <> 'submitted'
              and (t.deadline_at is null or t.deadline_at > now()) order by t.started_at desc limit 1) as open_id
    from revision_assignments g
    join revision_assessments a on a.id = g.assessment_id
    join subjects s on s.id = a.subject_id
    left join profiles b on b.id = g.assigned_by
    join lateral (select count(*) n, sum(q.marks) marks from revision_assessment_questions aq join revision_questions q on q.id = aq.question_id
                  where aq.assessment_id = a.id and q.status = 'approved') q on q.n > 0
    left join lateral (select t.id, t.submitted_at from revision_attempts t
      where t.student_id = p_student and t.assessment_id = a.id and t.status = 'submitted' and t.started_at >= g.created_at
      order by t.submitted_at limit 1) f on true
    where g.student_id = p_student and (f.submitted_at is null or f.submitted_at > now() - interval '14 days')
    order by (f.submitted_at is not null), g.due_at nulls last limit 50) r);
end;
$$;

-- ------------------------------------------------------------
-- Taking a test
-- ------------------------------------------------------------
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

-- The test as its own student may see it: the answer key and marks only once it is submitted.
create or replace function _revision_attempt_json(p_attempt uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select to_jsonb(a) - 'student_id' - 'request_id' || jsonb_build_object(
    'now', now(),
    'items', (select jsonb_agg(
        jsonb_build_object('position', i.position, 'marks', i.marks, 'question', i.question, 'response', i.response)
        || case when a.status = 'submitted' then jsonb_build_object('id', i.id, 'answer_key', i.answer_key, 'outcome', i.outcome,
             'marks_awarded', i.marks_awarded, 'feedback', i.feedback, 'needs_review', i.needs_review,
             'marked_by_teacher', i.marked_by is not null) else '{}'::jsonb end
        order by i.position) from revision_attempt_items i where i.attempt_id = a.id))
  from revision_attempts a where a.id = p_attempt;
$$;

create or replace function revision_get_attempt(p_student uuid, p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_student(p_student);
  if not exists (select 1 from revision_attempts where id = p_attempt and student_id = p_student) then return null; end if;
  return _revision_attempt_json(p_attempt);
end;
$$;

-- p_response: {"option": id} or {"text": "..."}; null clears the answer.
create or replace function revision_save_answer(p_student uuid, p_attempt uuid, p_position int, p_response jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_a revision_attempts%rowtype; v_q jsonb;
begin
  perform _revision_require_student(p_student);
  -- Share lock: closing the test waits for this answer, and no answer can arrive after it is closed.
  select * into v_a from revision_attempts where id = p_attempt and student_id = p_student for share;
  if not found then raise exception 'revision:not_found'; end if;
  if v_a.status <> 'in_progress' then raise exception 'revision:already_submitted'; end if;
  if v_a.deadline_at is not null and clock_timestamp() > v_a.deadline_at + interval '5 seconds' then raise exception 'revision:time_up'; end if;
  select question into v_q from revision_attempt_items where attempt_id = p_attempt and position = p_position;
  if not found then raise exception 'revision:not_found'; end if;
  if p_response is not null then
    if v_q ->> 'kind' in ('multiple_choice', 'true_false') then
      if not exists (select 1 from jsonb_array_elements(v_q -> 'options') o where o.value ->> 'id' = p_response ->> 'option') then
        raise exception 'revision:bad_answer';
      end if;
      p_response := jsonb_build_object('option', p_response ->> 'option');
    else
      if jsonb_typeof(p_response -> 'text') is distinct from 'string' or char_length(p_response ->> 'text') > 5000 then
        raise exception 'revision:bad_answer';
      end if;
      p_response := case when btrim(p_response ->> 'text') = '' then null else jsonb_build_object('text', p_response ->> 'text') end;
    end if;
  end if;
  update revision_attempt_items set response = p_response, answered_at = case when p_response is null then null else now() end
  where attempt_id = p_attempt and position = p_position;
end;
$$;

-- Closes the test (no more answers) and hands the server what it needs to mark it. Null if already marked.
create or replace function revision_close_attempt(p_student uuid, p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_a revision_attempts%rowtype;
begin
  perform _revision_require_student(p_student);
  select * into v_a from revision_attempts where id = p_attempt and student_id = p_student for update;
  if not found then raise exception 'revision:not_found'; end if;
  if v_a.status = 'submitted' then return null; end if;
  if v_a.status = 'in_progress' then
    update revision_attempts set status = 'marking',
      submitted_at = least(clock_timestamp(), coalesce(v_a.deadline_at, 'infinity')),
      auto_submitted = v_a.deadline_at is not null and clock_timestamp() >= v_a.deadline_at,
      seconds_taken = extract(epoch from least(clock_timestamp(), coalesce(v_a.deadline_at, 'infinity')) - v_a.started_at)::int
    where id = p_attempt;
  end if;
  return (select jsonb_agg(jsonb_build_object('position', position, 'marks', marks, 'kind', question ->> 'kind',
            'prompt', question ->> 'prompt', 'response', response, 'answer_key', answer_key) order by position)
          from revision_attempt_items where attempt_id = p_attempt);
end;
$$;

create or replace function _revision_total_attempt(p_attempt uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  update revision_attempts a set
    marks_obtained = t.got, correct_count = t.correct, partial_count = t.partial, incorrect_count = t.incorrect,
    unanswered_count = t.unanswered, review_count = t.review
  from (
    select coalesce(sum(marks_awarded), 0) got, count(*) filter (where outcome = 'correct') correct,
           count(*) filter (where outcome = 'partial') partial, count(*) filter (where outcome = 'incorrect') incorrect,
           count(*) filter (where outcome = 'unanswered') unanswered, count(*) filter (where needs_review) review
    from revision_attempt_items where attempt_id = p_attempt
  ) t where a.id = p_attempt;
$$;

create or replace function _revision_refresh_topics(p_student uuid, p_topics uuid[]) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into revision_topic_progress (student_id, topic_id, answered, recent_percent, level, updated_at)
  select p_student, x.topic_id, x.answered, x.pct,
         case when x.answered >= 5 and x.pct >= 80 then 'mastered' when x.pct < 50 then 'revise' else 'learning' end, now()
  from (
    select r.topic_id, max(r.answered) as answered,
           round(100 * sum(r.marks_awarded) / sum(r.marks))::int as pct
    from (
      select i.topic_id, i.marks, i.marks_awarded,
             count(*) over (partition by i.topic_id) as answered,
             row_number() over (partition by i.topic_id order by a.submitted_at desc, i.position desc) as recent
      from revision_attempt_items i join revision_attempts a on a.id = i.attempt_id
      where i.student_id = p_student and i.topic_id = any (p_topics) and a.status = 'submitted'
    ) r where r.recent <= 10 group by r.topic_id
  ) x
  on conflict (student_id, topic_id) do update set
    answered = excluded.answered, recent_percent = excluded.recent_percent, level = excluded.level, updated_at = excluded.updated_at;
$$;

-- p_marks: [{"position","outcome","marks","feedback","review"}], one for every question.
create or replace function revision_finish_attempt(p_student uuid, p_attempt uuid, p_marks jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_a revision_attempts%rowtype; v_n int;
begin
  select * into v_a from revision_attempts where id = p_attempt and student_id = p_student for update;
  if not found then raise exception 'revision:not_found'; end if;
  if v_a.status = 'submitted' then return; end if; -- sent twice: the first result stands
  if v_a.status <> 'marking' then raise exception 'revision:not_closed'; end if;
  update revision_attempt_items i set
    outcome = m.value ->> 'outcome', marks_awarded = (m.value ->> 'marks')::numeric, first_marks = (m.value ->> 'marks')::numeric,
    feedback = m.value ->> 'feedback', needs_review = coalesce((m.value ->> 'review')::boolean, false), marked_at = now()
  from jsonb_array_elements(p_marks) m
  where i.attempt_id = p_attempt and i.position = (m.value ->> 'position')::int;
  get diagnostics v_n = row_count;
  if v_n <> v_a.question_count or exists (select 1 from revision_attempt_items where attempt_id = p_attempt and (outcome is null or marks_awarded is null)) then
    raise exception 'revision:not_closed';
  end if;
  update revision_attempts set status = 'submitted' where id = p_attempt;
  perform _revision_total_attempt(p_attempt);
  perform _revision_refresh_topics(p_student, (select array_agg(distinct topic_id) from revision_attempt_items where attempt_id = p_attempt));
end;
$$;

-- ------------------------------------------------------------
-- What a student sees
-- ------------------------------------------------------------
create or replace function revision_catalogue(p_grade text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'color', s.color, 'pathway', s.pathway,
           'topics', coalesce(q.topics, 0), 'questions', coalesce(q.questions, 0)) order by s.order_index, s.name), '[]'::jsonb)
  from subjects s
  left join (select subject_id, count(distinct topic_id) topics, count(*) questions from revision_questions
             where status = 'approved' and grade_code = p_grade group by subject_id) q on q.subject_id = s.id
  where s.active and s.level = education_level_for_grade(p_grade);
$$;

create or replace function revision_topic_list(p_grade text, p_subject uuid, p_student uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'subject_id', s.id, 'subject', s.name,
           'strand', st.name, 'sub_strand', ss.name, 'questions', q.n,
           'outcomes', (select coalesce(jsonb_agg(o.description order by o.order_index), '[]'::jsonb) from revision_outcomes o where o.topic_id = t.id),
           'percent', p.recent_percent, 'level', p.level)
         order by s.order_index, st.order_index, ss.order_index, t.order_index), '[]'::jsonb)
  from revision_topics t
  join subjects s on s.id = t.subject_id and s.active
  join revision_sub_strands ss on ss.id = t.sub_strand_id
  join revision_strands st on st.id = ss.strand_id
  join lateral (select count(*) n from revision_questions q where q.topic_id = t.id and q.status = 'approved') q on q.n > 0
  left join revision_topic_progress p on p.topic_id = t.id and p.student_id = p_student
  where t.grade_code = p_grade and (p_subject is null or t.subject_id = p_subject);
$$;

create or replace function revision_papers(p_grade text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'kind', a.kind, 'subject', s.name, 'minutes', a.duration_minutes,
           'instructions', a.instructions, 'permission', case when a.kind = 'past_paper' then a.permission_note end,
           'questions', q.n, 'marks', q.marks) order by s.order_index, a.created_at desc), '[]'::jsonb)
  from revision_assessments a
  join subjects s on s.id = a.subject_id and s.active
  join lateral (select count(*) n, sum(q.marks) marks from revision_assessment_questions aq join revision_questions q on q.id = aq.question_id
                where aq.assessment_id = a.id and q.status = 'approved') q on q.n > 0
  where a.status = 'published' and a.grade_code = p_grade;
$$;

create or replace function _revision_student_json(p_student uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'tests', (select count(*) from revision_attempts where student_id = p_student and status = 'submitted'),
    'average', (select round(avg(100 * marks_obtained / nullif(total_marks, 0)))::int from revision_attempts where student_id = p_student and status = 'submitted'),
    'questions', (select count(*) from revision_attempt_items i join revision_attempts a on a.id = i.attempt_id
                  where a.student_id = p_student and a.status = 'submitted' and i.outcome <> 'unanswered'),
    'subjects', (select coalesce(jsonb_agg(x order by x ->> 'name'), '[]'::jsonb) from (
        select jsonb_build_object('id', s.id, 'name', s.name, 'color', s.color, 'percent', round(avg(p.recent_percent))::int,
                 'topics', count(*), 'mastered', count(*) filter (where p.level = 'mastered')) x
        from revision_topic_progress p join revision_topics t on t.id = p.topic_id join subjects s on s.id = t.subject_id
        where p.student_id = p_student group by s.id) y),
    'topics', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'subject', s.name, 'grade', t.grade_code,
                 'percent', p.recent_percent, 'level', p.level, 'answered', p.answered) order by p.recent_percent, t.name), '[]'::jsonb)
        from revision_topic_progress p join revision_topics t on t.id = p.topic_id join subjects s on s.id = t.subject_id where p.student_id = p_student),
    'recent', (select coalesce(jsonb_agg(to_jsonb(r) order by r.submitted_at desc), '[]'::jsonb) from (
        select id, title, mode, submitted_at, total_marks, marks_obtained, review_count from revision_attempts
        where student_id = p_student and status = 'submitted' order by submitted_at desc limit 10) r)
  );
$$;

create or replace function revision_my_progress(p_student uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_student(p_student);
  return _revision_student_json(p_student) || jsonb_build_object('unfinished', (
    select coalesce(jsonb_agg(to_jsonb(r) order by r.started_at desc), '[]'::jsonb) from (
      select a.id, a.title, a.started_at, a.deadline_at, a.status, a.question_count,
             (select count(*) from revision_attempt_items i where i.attempt_id = a.id and i.response is not null) as answered,
             (a.status = 'marking' or a.deadline_at < now()) as expired
      from revision_attempts a where a.student_id = p_student and a.status <> 'submitted' order by a.started_at desc limit 10) r));
end;
$$;

create or replace function revision_my_results(p_student uuid, p_limit int, p_offset int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_student(p_student);
  return (select coalesce(jsonb_agg(to_jsonb(r) order by r.submitted_at desc, r.id), '[]'::jsonb) from (
    select id, title, mode, submitted_at, seconds_taken, question_count, total_marks, marks_obtained, review_count
    from revision_attempts where student_id = p_student and status = 'submitted'
    order by submitted_at desc, id limit least(p_limit, 50) offset greatest(p_offset, 0)) r);
end;
$$;

-- ------------------------------------------------------------
-- What teachers and administrators see
-- ------------------------------------------------------------
create or replace function revision_marking_queue(p_actor uuid, p_limit int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_all boolean := revision_can_manage(p_actor); v_admin boolean := revision_is_admin(p_actor);
begin
  if not v_all and not revision_is_teacher(p_actor) then raise exception 'revision:not_allowed'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(r) order by r.marked_at, r.id), '[]'::jsonb) from (
    select i.id, i.marked_at, i.marks, i.marks_awarded, i.feedback, i.question, i.answer_key, i.response, a.grade_code,
           -- Named only for the student's own teacher or an administrator.
           case when v_admin or revision_teaches(p_actor, i.student_id) then p.full_name end as student_name
    from revision_attempt_items i
    join revision_attempts a on a.id = i.attempt_id and a.status = 'submitted'
    join profiles p on p.id = i.student_id
    where i.needs_review and (v_all or revision_teaches(p_actor, i.student_id))
    order by i.marked_at, i.id limit least(p_limit, 50)) r);
end;
$$;

-- Changes the marks of one answer, from the marking list or from the student's test. Written answers and filled blanks:
-- the student's own teacher, or an administrator. A chosen option: only an administrator, for a question that was wrong.
-- Teachers with question access may also do the first check of any written answer in the marking list.
create or replace function revision_mark_answer(p_actor uuid, p_item uuid, p_marks numeric, p_feedback text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_i revision_attempt_items%rowtype;
begin
  select i.* into v_i from revision_attempt_items i join revision_attempts a on a.id = i.attempt_id and a.status = 'submitted' where i.id = p_item for update of i;
  if not found or not (revision_is_admin(p_actor) or revision_teaches(p_actor, v_i.student_id) or (v_i.needs_review and revision_can_manage(p_actor))) then
    raise exception 'revision:not_found';
  end if;
  if v_i.outcome = 'unanswered' then raise exception 'revision:not_found'; end if;
  if v_i.question ->> 'kind' in ('multiple_choice', 'true_false') and not revision_is_admin(p_actor) then raise exception 'revision:admin_marks'; end if;
  if p_marks is null or p_marks < 0 or p_marks > v_i.marks then raise exception 'revision:bad_marks'; end if;
  if char_length(p_feedback) > 2000 then raise exception 'revision:bad_answer'; end if;
  update revision_attempt_items set marks_awarded = p_marks, feedback = coalesce(nullif(btrim(p_feedback), ''), feedback), needs_review = false,
    marked_by = p_actor, marked_at = now(),
    outcome = case when p_marks >= v_i.marks then 'correct' when p_marks > 0 then 'partial' else 'incorrect' end
  where id = p_item;
  perform _revision_total_attempt(v_i.attempt_id);
  if v_i.topic_id is not null then perform _revision_refresh_topics(v_i.student_id, array[v_i.topic_id]); end if;
end;
$$;

-- Which topics are hard, and the wrong answers chosen most. Totals only, never names. A teacher sees a
-- percentage only when at least 3 students are behind it, so it cannot point at one child.
create or replace function revision_insights(p_actor uuid, p_grade text, p_subject uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_min int := case when revision_is_admin(p_actor) then 1 else 3 end;
begin
  if not revision_is_admin(p_actor) and not revision_is_teacher(p_actor) then raise exception 'revision:not_allowed'; end if;
  return jsonb_build_object(
    'topics', (select coalesce(jsonb_agg(to_jsonb(x) order by x.percent nulls last, x.name), '[]'::jsonb) from (
      select t.id, t.name, s.name as subject, count(distinct i.student_id) as students, count(*) as answers,
             case when count(distinct i.student_id) >= v_min then round(100 * sum(i.marks_awarded) / sum(i.marks))::int end as percent
      from revision_topics t join subjects s on s.id = t.subject_id
      join revision_attempt_items i on i.topic_id = t.id and i.outcome is not null
      where t.grade_code = p_grade and (p_subject is null or t.subject_id = p_subject)
      group by t.id, s.name) x),
    'questions', (select coalesce(jsonb_agg(to_jsonb(x) order by x.percent, x.id), '[]'::jsonb) from (
      select q.id, q.prompt, t.name as topic, count(distinct i.student_id) as students,
             round(100 * sum(i.marks_awarded) / sum(i.marks))::int as percent, q.common_mistake,
             (select o.body from revision_attempt_items w join revision_options o on o.id = (w.response ->> 'option')::uuid
              where w.question_id = q.id and w.outcome = 'incorrect' group by o.id, o.body order by count(*) desc, o.id limit 1) as wrong_choice
      from revision_questions q join revision_topics t on t.id = q.topic_id
      join revision_attempt_items i on i.question_id = q.id and i.outcome is not null
      where q.grade_code = p_grade and (p_subject is null or q.subject_id = p_subject)
      group by q.id, t.name
      having count(distinct i.student_id) >= v_min and sum(i.marks_awarded) < 0.6 * sum(i.marks)
      order by sum(i.marks_awarded) / sum(i.marks), q.id limit 15) x));
end;
$$;

create or replace function revision_students(p_actor uuid, p_limit int, p_offset int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_admin boolean := revision_is_admin(p_actor);
begin
  if not v_admin and not revision_is_teacher(p_actor) then raise exception 'revision:not_allowed'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(r) order by lower(r.name), r.id), '[]'::jsonb) from (
    select p.id, p.full_name as name, sp.grade_code, count(*) as tests,
           round(avg(100 * a.marks_obtained / nullif(a.total_marks, 0)))::int as average, max(a.submitted_at) as last_at
    from revision_attempts a join profiles p on p.id = a.student_id left join student_profiles sp on sp.profile_id = p.id
    where a.status = 'submitted' and (v_admin or (
      a.student_id in (select student_id from subscriptions where teacher_id = p_actor) and revision_teaches(p_actor, a.student_id)))
    group by p.id, sp.grade_code order by lower(p.full_name), p.id limit least(p_limit, 100) offset greatest(p_offset, 0)) r);
end;
$$;

create or replace function revision_student_report(p_actor uuid, p_student uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not (revision_is_admin(p_actor) or revision_teaches(p_actor, p_student)) then return null; end if;
  return (select _revision_student_json(p_student) || jsonb_build_object('name', p.full_name) from profiles p where p.id = p_student and p.role = 'student');
end;
$$;

-- One finished test with every answer, for the student's own teacher or an administrator. Null for anyone else.
create or replace function revision_staff_attempt(p_actor uuid, p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_student uuid;
begin
  select student_id into v_student from revision_attempts where id = p_attempt and status = 'submitted';
  if v_student is null or not (revision_is_admin(p_actor) or revision_teaches(p_actor, v_student)) then return null; end if;
  return _revision_attempt_json(p_attempt) || jsonb_build_object('student_id', v_student, 'student_name', (select full_name from profiles where id = v_student),
    -- Only answers whose marks a person has changed: what the computer gave, and who changed it.
    'changes', (select coalesce(jsonb_agg(jsonb_build_object('position', i.position, 'first_marks', i.first_marks, 'by', p.full_name, 'at', i.marked_at) order by i.position), '[]'::jsonb)
                from revision_attempt_items i join profiles p on p.id = i.marked_by where i.attempt_id = p_attempt));
end;
$$;

-- ------------------------------------------------------------
-- AI question writer: monthly limit
-- ------------------------------------------------------------
create or replace function revision_ai_start(p_admin uuid, p_topic uuid, p_count int, p_monthly_limit int) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if not revision_is_admin(p_admin) then raise exception 'revision:not_allowed'; end if;
  perform pg_advisory_xact_lock(hashtext('revision_ai_jobs'));
  -- Failed requests count too: they may still have cost money.
  if p_count + coalesce((select sum(question_count) from revision_ai_jobs
      where created_at >= date_trunc('month', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi'), 0) > p_monthly_limit then
    raise exception 'revision:ai_limit';
  end if;
  insert into revision_ai_jobs (requested_by, topic_id, question_count) values (p_admin, p_topic, p_count) returning id into v_id;
  return v_id;
end;
$$;

create or replace function revision_ai_finish(p_job uuid, p_status text, p_added int, p_model text, p_input int, p_output int, p_error text) returns void
language sql security definer set search_path = public, pg_temp as $$
  update revision_ai_jobs set status = p_status, added = p_added, model = p_model, input_tokens = p_input, output_tokens = p_output,
    error = left(p_error, 500), finished_at = now() where id = p_job;
$$;

-- ------------------------------------------------------------
-- Managing the question bank: reading
-- ------------------------------------------------------------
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

create or replace function revision_manage_home(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_manage boolean := revision_can_manage(p_actor);
begin
  if not revision_is_admin(p_actor) and not revision_is_teacher(p_actor) then raise exception 'revision:not_allowed'; end if;
  return jsonb_build_object('admin', revision_is_admin(p_actor), 'manage', v_manage,
    'counts', case when v_manage then (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from revision_questions group by status) c) end,
    'to_mark', (select count(*) from revision_attempt_items i where i.needs_review and (v_manage or revision_teaches(p_actor, i.student_id))));
end;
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

create or replace function revision_question(p_actor uuid, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_manager(p_actor);
  return _revision_question_json(p_id) || jsonb_build_object('history', (
    select coalesce(jsonb_agg(jsonb_build_object('action', e.action, 'at', e.created_at, 'by', p.full_name, 'note', e.note) order by e.id desc), '[]'::jsonb)
    from revision_review_events e left join profiles p on p.id = e.actor_id where e.question_id = p_id));
end;
$$;

create or replace function revision_manage_topics(p_actor uuid, p_grade text, p_subject uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_manager(p_actor);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'subject_id', s.id, 'subject', s.name, 'grade_code', t.grade_code,
            'strand', st.name, 'sub_strand', ss.name,
            'outcomes', (select coalesce(jsonb_agg(o.description order by o.order_index), '[]'::jsonb) from revision_outcomes o where o.topic_id = t.id),
            'approved', c.approved, 'waiting', c.waiting) order by t.grade_code, s.order_index, st.order_index, ss.order_index, t.order_index), '[]'::jsonb)
    from revision_topics t join subjects s on s.id = t.subject_id
    join revision_sub_strands ss on ss.id = t.sub_strand_id join revision_strands st on st.id = ss.strand_id
    join lateral (select count(*) filter (where status = 'approved') approved, count(*) filter (where status = 'in_review') waiting
                  from revision_questions q where q.topic_id = t.id) c on true
    where (p_grade is null or t.grade_code = p_grade) and (p_subject is null or t.subject_id = p_subject));
end;
$$;

create or replace function revision_manage_assessments(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_manager(p_actor);
  return (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id), '[]'::jsonb) from (
    select a.id, a.title, a.kind, a.status, a.grade_code, s.name as subject, a.duration_minutes, a.created_at,
           (revision_is_admin(p_actor) or (a.created_by = p_actor and a.kind <> 'past_paper')) as can_edit,
           (revision_is_admin(p_actor) or a.created_by = p_actor or a.status = 'published') as can_assign,
           (select count(*) from revision_assignments g where g.assessment_id = a.id and (g.assigned_by = p_actor or revision_is_admin(p_actor))) as assigned,
           (select count(*) from revision_assessment_questions aq join revision_questions q on q.id = aq.question_id and q.status = 'approved'
            where aq.assessment_id = a.id) as questions,
           (select count(*) from revision_attempts t where t.assessment_id = a.id and t.status = 'submitted') as taken
    from revision_assessments a join subjects s on s.id = a.subject_id order by a.created_at desc, a.id limit 200) r);
end;
$$;

create or replace function revision_assessment(p_actor uuid, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_manager(p_actor);
  return (select to_jsonb(a) || jsonb_build_object('question_ids', (select coalesce(jsonb_agg(aq.question_id order by aq.position), '[]'::jsonb)
            from revision_assessment_questions aq join revision_questions q on q.id = aq.question_id and q.status = 'approved' where aq.assessment_id = a.id))
          from revision_assessments a where a.id = p_id);
end;
$$;

create or replace function revision_editor_list(p_admin uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not revision_is_admin(p_admin) then raise exception 'revision:not_allowed'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'specialty', t.specialty, 'on', e.teacher_id is not null) order by lower(p.full_name)), '[]'::jsonb)
    from teacher_profiles t join profiles p on p.id = t.profile_id and p.role = 'teacher' left join revision_editors e on e.teacher_id = p.id
    where t.approved);
end;
$$;

-- ------------------------------------------------------------
-- Account deletion (both paths; the "scrub" path keeps the profile row, so nothing would cascade)
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- Pictures for questions: anyone can view one, only the server can add one
-- ------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('revision-images', 'revision-images', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Pictures the server may delete: no question shows them, and no student's test does either (a finished test keeps
-- its own copy of each question). A week's wait leaves time to finish a question whose picture was just uploaded.
create or replace function revision_unused_pictures() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x.name), '[]'::jsonb) from (
    select o.name from storage.objects o
    where o.bucket_id = 'revision-images' and o.created_at < now() - interval '7 days'
      and not exists (select 1 from revision_questions q where q.figure ->> 'path' = o.name)
      and not exists (select 1 from revision_attempt_items i where i.question #>> '{figure,path}' = o.name)
    order by o.created_at limit 100) x;
$$;

-- ------------------------------------------------------------
-- Nobody but the server
-- ------------------------------------------------------------
do $$
declare r record;
begin
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'revision\_%' loop
    execute format('alter table public.%I enable row level security', r.relname);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', r.relname);
    execute format('grant select, insert, update, delete on public.%I to service_role', r.relname);
  end loop;
  for r in select p.oid::regprocedure as sig, p.proname, p.prorettype = 'trigger'::regtype as is_trigger from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'revision\_%' or p.proname like '\_revision\_%' or p.proname = 'delete_user_revision') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
    if r.is_trigger or r.proname like '\_revision\_%' then
      execute format('revoke all on function %s from service_role', r.sig);
    else
      execute format('grant execute on function %s to service_role', r.sig);
    end if;
  end loop;
end;
$$;
