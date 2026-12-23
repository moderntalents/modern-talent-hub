-- Undoes 0034_protect_class_files.sql: puts back the exact rules from 0001 and 0008. Run by hand, only if needed.
-- WARNING: this reopens the gap (any signed-in account can open any class file).
begin;

alter policy "activity_materials_storage_read" on storage.objects to public
  using (bucket_id = 'activity-materials' and auth.role() = 'authenticated');
alter policy "lesson_materials_storage_read" on storage.objects to public
  using (bucket_id = 'lesson-materials' and auth.role() = 'authenticated');

alter policy "activity_materials_read" on activity_materials to public
  using (exists (
    select 1 from activities a
    where a.id = activity_id and (a.status = 'published' or a.teacher_id = auth.uid() or is_admin())
  ));
alter policy "lesson_materials_read" on lesson_materials to public
  using (exists (
    select 1 from lessons l
    where l.id = lesson_id and (l.status = 'published' or l.teacher_id = auth.uid() or is_admin())
  ));
alter policy "live_sessions_read" on live_sessions to public
  using (
    teacher_id = auth.uid()
    or is_admin()
    or (lesson_id is not null and exists (
          select 1 from lessons l where l.id = lesson_id and l.status = 'published'))
    or (activity_id is not null and exists (
          select 1 from activities a where a.id = activity_id and a.status = 'published'))
  );

drop function caller_can_open_activity_files(text);
drop function caller_age_cleared();

commit;
