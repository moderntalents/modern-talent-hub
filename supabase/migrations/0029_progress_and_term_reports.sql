-- Modern Talent Hub — student progress notes and term assessment reports.
-- Run after 0028_hide_profile_phone.sql. Run this file ONCE. Adds NEW objects only; nothing existing is changed.
--
-- Two tables:
--   progress_entries  a coach's dated note about one student in one activity, with an optional rating
--   term_reports      the official "Student Assessment Report Form": one per student, activity, year and term
--
-- Who may do what (all of it enforced here, not only in the app):
--   * The coach–student link is the EXISTING one: an active subscription to the coach's own activity
--     (messaging_active_subscription, 0011). There is no second list of "a coach's students".
--   * A coach writes only for such a student, while the coach is approved and both are age-cleared.
--   * A coach reads only what they wrote. When the enrolment ends it becomes read-only (the same rule as
--     messages). A coach who is no longer approved reads nothing.
--   * A student reads their own progress notes and their own PUBLISHED reports, never a draft.
--   * An administrator reads everything and changes nothing.
--   * Browsers can never write: no insert/update/delete policy or grant exists. Writes go through the
--     functions below, which only the server (service role) can run.
--
-- Failures are raised as "progress:<reason>" (see lib/progress/rules.ts for the words people see).

-- ------------------------------------------------------------
-- Tables
-- ------------------------------------------------------------

-- activity_id / teacher_id become null if the activity or the coach's account is deleted: the student
-- keeps their record (as with published lessons). activity_title is a copy, so it still reads properly.
create table progress_entries (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references profiles(id) on delete cascade,
  activity_id uuid references activities(id) on delete set null,
  teacher_id uuid references profiles(id) on delete set null,
  activity_title text not null,
  entry_date date not null,
  skill text check (char_length(skill) between 1 and 60),
  level text check (level in ('beyond', 'meeting', 'approaching', 'below')),
  note text not null check (char_length(note) between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_progress_entries_student on progress_entries (student_id, entry_date desc);
create index idx_progress_entries_teacher on progress_entries (teacher_id, entry_date desc);
create index idx_progress_entries_activity on progress_entries (activity_id);

create trigger trg_progress_entries_updated_at
  before update on progress_entries
  for each row execute function set_updated_at();

create table term_reports (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references profiles(id) on delete cascade,
  activity_id uuid references activities(id) on delete set null,
  teacher_id uuid references profiles(id) on delete set null,
  year int not null check (year between 2020 and 2100),
  term smallint not null check (term between 1 and 3),
  status text not null default 'draft' check (status in ('draft', 'published')),
  -- As they were when the report was written.
  activity_title text not null,
  school_name text,
  activity_level text check (char_length(activity_level) <= 60),
  report_date date not null,
  -- "Areas of Achievement": [{"skill": "Stance", "level": "meeting"}, ...] in the coach's order.
  -- level is null only while the report is a draft.
  ratings jsonb not null default '[]'::jsonb check (jsonb_typeof(ratings) = 'array'),
  remarks text not null default '' check (char_length(remarks) <= 2000),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, activity_id, year, term),
  check ((status = 'published') = (published_at is not null))
);
create index idx_term_reports_teacher on term_reports (teacher_id, year desc, term desc);
create index idx_term_reports_activity on term_reports (activity_id);
create index idx_term_reports_period on term_reports (year desc, term desc);

create trigger trg_term_reports_updated_at
  before update on term_reports
  for each row execute function set_updated_at();

-- ------------------------------------------------------------
-- Reading
-- ------------------------------------------------------------

-- May the CALLER read this row as its student or its coach? Takes the row's id, never a person's, so it
-- reveals nothing about anyone else. If a guardian withdraws approval, neither side can read it.
create or replace function caller_can_read_progress_entry(p_entry uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from progress_entries e
    where e.id = p_entry
      and age_cleared(e.student_id)
      and (
        e.student_id = auth.uid()
        or (
          e.teacher_id = auth.uid()
          and age_cleared(e.teacher_id)
          and exists (select 1 from teacher_profiles tp where tp.profile_id = e.teacher_id and tp.approved)
        )
      )
  );
$$;

create or replace function caller_can_read_term_report(p_report uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from term_reports r
    where r.id = p_report
      and age_cleared(r.student_id)
      and (
        (r.student_id = auth.uid() and r.status = 'published')
        or (
          r.teacher_id = auth.uid()
          and age_cleared(r.teacher_id)
          and exists (select 1 from teacher_profiles tp where tp.profile_id = r.teacher_id and tp.approved)
        )
      )
  );
$$;

alter table progress_entries enable row level security;
alter table term_reports enable row level security;

create policy "progress_entries_read" on progress_entries for select
  using (is_admin() or ((student_id = auth.uid() or teacher_id = auth.uid()) and caller_can_read_progress_entry(id)));

create policy "term_reports_read" on term_reports for select
  using (is_admin() or ((student_id = auth.uid() or teacher_id = auth.uid()) and caller_can_read_term_report(id)));

-- (No insert, update or delete policy on purpose.)
revoke all on progress_entries, term_reports from anon, authenticated;
grant select on progress_entries, term_reports to authenticated;

-- ------------------------------------------------------------
-- Writing (server only)
-- ------------------------------------------------------------

-- May this coach record progress for this student in this activity right now?
create or replace function progress_can_record(p_teacher uuid, p_student uuid, p_activity uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select p_activity is not null
     and exists (select 1 from profiles where id = p_teacher and role = 'teacher')
     and exists (select 1 from profiles where id = p_student and role = 'student')
     and exists (select 1 from teacher_profiles where profile_id = p_teacher and approved)
     and age_cleared(p_teacher)
     and age_cleared(p_student)
     and messaging_active_subscription(p_student, p_teacher, p_activity);
$$;

-- The coach's current students, one row per enrolment. Coaches cannot read student profiles, so this hands
-- back only what the report form needs: the name and the school. Never a phone number, age or grade.
create or replace function progress_roster(p_teacher uuid)
returns table (
  student_id uuid,
  student_name text,
  school_name text,
  activity_id uuid,
  activity_title text,
  activity_type text,
  activity_level text
)
language sql stable security definer set search_path = public as $$
  select s.student_id, p.full_name, sp.school_name, a.id, a.title, a.activity_type, a.level
  from subscriptions s
  join activities a on a.id = s.activity_id
  join profiles p on p.id = s.student_id
  left join student_profiles sp on sp.profile_id = s.student_id
  where s.teacher_id = p_teacher
    and progress_can_record(p_teacher, s.student_id, s.activity_id)
  order by lower(p.full_name), lower(a.title), s.student_id, a.id;
$$;

-- Adds a progress note, or changes one the same coach wrote (p_entry). Returns its id.
create or replace function save_progress_entry(
  p_teacher uuid,
  p_student uuid,
  p_activity uuid,
  p_entry uuid,
  p_date date,
  p_skill text,
  p_level text,
  p_note text
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_skill text := nullif(btrim(coalesce(p_skill, '')), '');
  v_note text := btrim(coalesce(p_note, ''));
begin
  if not progress_can_record(p_teacher, p_student, p_activity) then
    raise exception 'progress:not_allowed';
  end if;
  if v_note = '' then raise exception 'progress:note_empty'; end if;
  if char_length(v_note) > 1000 then raise exception 'progress:note_too_long'; end if;
  if char_length(v_skill) > 60 then raise exception 'progress:skill_too_long'; end if;
  if p_level is not null and p_level not in ('beyond', 'meeting', 'approaching', 'below') then
    raise exception 'progress:bad_level';
  end if;
  if p_date is null or p_date > (now() at time zone 'Africa/Nairobi')::date or p_date < date '2020-01-01' then
    raise exception 'progress:bad_date';
  end if;

  if p_entry is null then
    insert into progress_entries (student_id, activity_id, teacher_id, activity_title, entry_date, skill, level, note)
    select p_student, a.id, p_teacher, a.title, p_date, v_skill, p_level, v_note
    from activities a where a.id = p_activity
    returning id into v_id;
  else
    update progress_entries
       set entry_date = p_date, skill = v_skill, level = p_level, note = v_note
     where id = p_entry and teacher_id = p_teacher and student_id = p_student and activity_id = p_activity
    returning id into v_id;
    if v_id is null then raise exception 'progress:not_found'; end if;
  end if;
  return v_id;
end;
$$;

-- Deletes a progress note the same coach wrote, while the student is still enrolled with them.
create or replace function delete_progress_entry(p_teacher uuid, p_entry uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_row progress_entries%rowtype;
begin
  select * into v_row from progress_entries where id = p_entry and teacher_id = p_teacher;
  if not found then raise exception 'progress:not_found'; end if;
  if not progress_can_record(p_teacher, v_row.student_id, v_row.activity_id) then
    raise exception 'progress:not_allowed';
  end if;
  delete from progress_entries where id = p_entry;
end;
$$;

-- Creates or updates the DRAFT report for this student, activity, year and term. Returns its id.
-- A published report has to be reopened first, so what a student is reading never changes under them.
create or replace function save_term_report(
  p_teacher uuid,
  p_student uuid,
  p_activity uuid,
  p_year int,
  p_term int,
  p_level text,
  p_report_date date,
  p_ratings jsonb,
  p_remarks text
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_today date := (now() at time zone 'Africa/Nairobi')::date;
  v_level text := nullif(btrim(coalesce(p_level, '')), '');
  v_remarks text := btrim(coalesce(p_remarks, ''));
  v_ratings jsonb := '[]'::jsonb;
  v_seen text[] := '{}';
  v_item jsonb;
  v_skill text;
  v_item_level text;
begin
  if not progress_can_record(p_teacher, p_student, p_activity) then
    raise exception 'progress:not_allowed';
  end if;
  if p_term is null or p_term not between 1 and 3
     or p_year is null or p_year not between extract(year from v_today)::int - 1 and extract(year from v_today)::int then
    raise exception 'progress:bad_term';
  end if;
  if p_report_date is null or p_report_date > v_today or p_report_date < make_date(p_year, 1, 1) then
    raise exception 'progress:bad_date';
  end if;
  if char_length(v_level) > 60 then raise exception 'progress:activity_level_too_long'; end if;
  if char_length(v_remarks) > 2000 then raise exception 'progress:remarks_too_long'; end if;

  if p_ratings is null or jsonb_typeof(p_ratings) <> 'array' then raise exception 'progress:bad_ratings'; end if;
  if jsonb_array_length(p_ratings) > 12 then raise exception 'progress:too_many_skills'; end if;
  for v_item in select value from jsonb_array_elements(p_ratings) loop
    if jsonb_typeof(v_item) <> 'object' then raise exception 'progress:bad_ratings'; end if;
    v_skill := btrim(coalesce(v_item ->> 'skill', ''));
    v_item_level := v_item ->> 'level';
    if v_skill = '' then raise exception 'progress:skill_empty'; end if;
    if char_length(v_skill) > 60 then raise exception 'progress:skill_too_long'; end if;
    if v_item_level is not null and v_item_level not in ('beyond', 'meeting', 'approaching', 'below') then
      raise exception 'progress:bad_level';
    end if;
    if lower(v_skill) = any (v_seen) then raise exception 'progress:skill_repeated'; end if;
    v_seen := v_seen || lower(v_skill);
    v_ratings := v_ratings || jsonb_build_array(jsonb_build_object('skill', v_skill, 'level', v_item_level));
  end loop;

  insert into term_reports as r
    (student_id, activity_id, teacher_id, year, term, activity_title, school_name, activity_level, report_date, ratings, remarks)
  select p_student, a.id, p_teacher, p_year, p_term, a.title, nullif(btrim(coalesce(sp.school_name, '')), ''),
         v_level, p_report_date, v_ratings, v_remarks
  from activities a
  left join student_profiles sp on sp.profile_id = p_student
  where a.id = p_activity
  on conflict (student_id, activity_id, year, term) do update
    set activity_title = excluded.activity_title, school_name = excluded.school_name,
        activity_level = excluded.activity_level, report_date = excluded.report_date,
        ratings = excluded.ratings, remarks = excluded.remarks
    where r.status = 'draft' and r.teacher_id = p_teacher
  returning r.id into v_id;

  if v_id is null then raise exception 'progress:already_published'; end if;
  return v_id;
end;
$$;

-- Publishes a report (the student can read it) or reopens it for correction (the student no longer can).
create or replace function set_term_report_published(p_teacher uuid, p_report uuid, p_published boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_row term_reports%rowtype;
begin
  select * into v_row from term_reports where id = p_report and teacher_id = p_teacher for update;
  if not found then raise exception 'progress:not_found'; end if;
  if not progress_can_record(p_teacher, v_row.student_id, v_row.activity_id) then
    raise exception 'progress:not_allowed';
  end if;

  if p_published is true then
    if v_row.status = 'published' then return; end if;
    if jsonb_array_length(v_row.ratings) = 0
       or exists (select 1 from jsonb_array_elements(v_row.ratings) x where x.value ->> 'level' is null) then
      raise exception 'progress:incomplete';
    end if;
    update term_reports set status = 'published', published_at = now() where id = p_report;
  else
    update term_reports set status = 'draft', published_at = null where id = p_report;
  end if;
end;
$$;

-- Deletes a report that is still a draft.
create or replace function delete_term_report_draft(p_teacher uuid, p_report uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_row term_reports%rowtype;
begin
  select * into v_row from term_reports where id = p_report and teacher_id = p_teacher for update;
  if not found then raise exception 'progress:not_found'; end if;
  if not progress_can_record(p_teacher, v_row.student_id, v_row.activity_id) then
    raise exception 'progress:not_allowed';
  end if;
  if v_row.status = 'published' then raise exception 'progress:already_published'; end if;
  delete from term_reports where id = p_report;
end;
$$;

-- Account deletion, both paths (the "scrub" path keeps the profile row, so nothing would cascade).
--   A student's notes and reports are all deleted. A coach's drafts are deleted; the notes and published
--   reports they gave stay with the student, no longer linked to the coach.
create or replace function delete_user_progress(p_user uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from progress_entries where student_id = p_user;
  delete from term_reports where student_id = p_user or (teacher_id = p_user and status = 'draft');
  update progress_entries set teacher_id = null where teacher_id = p_user;
  update term_reports set teacher_id = null where teacher_id = p_user;
end;
$$;

-- ------------------------------------------------------------
-- Who may run what
-- ------------------------------------------------------------

revoke all on function caller_can_read_progress_entry(uuid) from public, anon;
revoke all on function caller_can_read_term_report(uuid) from public, anon;
grant execute on function caller_can_read_progress_entry(uuid) to authenticated, service_role;
grant execute on function caller_can_read_term_report(uuid) to authenticated, service_role;

revoke all on function progress_can_record(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function progress_roster(uuid) from public, anon, authenticated;
revoke all on function save_progress_entry(uuid, uuid, uuid, uuid, date, text, text, text) from public, anon, authenticated;
revoke all on function delete_progress_entry(uuid, uuid) from public, anon, authenticated;
revoke all on function save_term_report(uuid, uuid, uuid, int, int, text, date, jsonb, text) from public, anon, authenticated;
revoke all on function set_term_report_published(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function delete_term_report_draft(uuid, uuid) from public, anon, authenticated;
revoke all on function delete_user_progress(uuid) from public, anon, authenticated;

grant execute on function progress_can_record(uuid, uuid, uuid) to service_role;
grant execute on function progress_roster(uuid) to service_role;
grant execute on function save_progress_entry(uuid, uuid, uuid, uuid, date, text, text, text) to service_role;
grant execute on function delete_progress_entry(uuid, uuid) to service_role;
grant execute on function save_term_report(uuid, uuid, uuid, int, int, text, date, jsonb, text) to service_role;
grant execute on function set_term_report_published(uuid, uuid, boolean) to service_role;
grant execute on function delete_term_report_draft(uuid, uuid) to service_role;
grant execute on function delete_user_progress(uuid) to service_role;
