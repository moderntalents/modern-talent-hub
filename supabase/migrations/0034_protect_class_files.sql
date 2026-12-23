-- Protect class files, their names, and live-class entries.
--
-- Before: any signed-in account could open any file in activity-materials and lesson-materials (drafts too), and
-- file names and live-class entries of published classes could be read without logging in.
--
-- After:
--   * Activity files: the activity's own coach, admins, and students who are enrolled and cleared.
--   * Lesson files:   the lesson's own coach, admins, and anyone signed in and cleared, once the lesson is published.
--   * File names and live-class entries: the same people as before, but only signed in and cleared.
--   "Cleared" is age_cleared() (0011): an adult, or an under-18 whose parent or guardian approved the account.
--
-- Payment: a priced activity's enrolment can become 'active' only through a confirmed payment for the full amount
-- (guard_paid_enrolments, 0031 and 0032), so 'active' is the proof. Checking the price again here would shut out
-- students who joined properly while the activity was free.
--
-- Not touched: the coach's own upload/change/delete policies (*_teacher, *_teacher_write), and every other table.
-- No data changes. Undo with supabase/rollback/0034_protect_class_files_rollback.sql.

-- About the CALLER only. age_cleared(uuid) stays private, so nobody can ask about another person.
create function caller_age_cleared()
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select age_cleared(auth.uid());
$$;

-- May the CALLER open this activity's files as a student? Same meaning of "active" as messaging (0011): not past
-- its end date, and no end date means no end. Takes text because it is given a folder name, which may be anything.
create function caller_can_open_activity_files(p_activity text)
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select age_cleared(auth.uid()) and exists (
    select 1
    from subscriptions s
    join activities a on a.id = s.activity_id
    where s.student_id = auth.uid()
      and a.id::text = p_activity
      and a.status = 'published'
      and s.status = 'active'
      and (s.current_period_end is null or s.current_period_end > now())
  );
$$;

revoke all on function caller_age_cleared() from public, anon;
revoke all on function caller_can_open_activity_files(text) from public, anon;
grant execute on function caller_age_cleared() to authenticated, service_role;
grant execute on function caller_can_open_activity_files(text) to authenticated, service_role;

-- 1. The files themselves. Files are stored under "<activity or lesson id>/…".
alter policy "activity_materials_storage_read" on storage.objects to authenticated
  using (bucket_id = 'activity-materials' and (
    is_admin() or caller_can_open_activity_files((storage.foldername(name))[1])
  ));

alter policy "lesson_materials_storage_read" on storage.objects to authenticated
  using (bucket_id = 'lesson-materials' and (
    is_admin()
    or (caller_age_cleared() and exists (
      select 1 from lessons l
      where l.id::text = (storage.foldername(storage.objects.name))[1] and l.status = 'published'))
  ));

-- 2. File names.
alter policy "activity_materials_read" on activity_materials to authenticated
  using (exists (
    select 1 from activities a
    where a.id = activity_id
      and (a.teacher_id = auth.uid() or is_admin() or (a.status = 'published' and caller_age_cleared()))
  ));

alter policy "lesson_materials_read" on lesson_materials to authenticated
  using (exists (
    select 1 from lessons l
    where l.id = lesson_id
      and (l.teacher_id = auth.uid() or is_admin() or (l.status = 'published' and caller_age_cleared()))
  ));

-- 3. Live-class entries.
alter policy "live_sessions_read" on live_sessions to authenticated
  using (
    teacher_id = auth.uid()
    or is_admin()
    or (caller_age_cleared() and (
      (lesson_id is not null and exists (
        select 1 from lessons l where l.id = lesson_id and l.status = 'published'))
      or (activity_id is not null and exists (
        select 1 from activities a where a.id = activity_id and a.status = 'published'))
    ))
  );
