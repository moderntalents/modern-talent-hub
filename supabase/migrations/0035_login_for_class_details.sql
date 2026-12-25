-- Lesson videos, homework and class places need a login.
--
-- Before: published lessons (with their video link), their homework, and published activities (with the class
-- place) could be read straight from the database without logging in. No page of the app shows them to visitors.
--
-- After: the same rows for the same people, but only when signed in. Visitors get nothing.
--
-- The public sharing pages are not affected: they read on the server and name each field they show
-- (lib/share/service.ts), so the video, homework and place never reach them.
--
-- Not touched: who may add, change or delete, and every other table. No data changes.
-- Undo with supabase/rollback/0035_login_for_class_details_rollback.sql.

alter policy "lessons_read_published_or_own" on lessons to authenticated;
alter policy "assignments_read" on assignments to authenticated;
alter policy "activities_read_published_or_own" on activities to authenticated;
