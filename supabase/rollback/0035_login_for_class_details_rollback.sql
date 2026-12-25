-- Undoes 0035_login_for_class_details.sql: puts back the rules from 0001. Run by hand, only if needed.
-- WARNING: this reopens the gap (anyone can read lesson videos, homework and class places without logging in).
begin;

alter policy "lessons_read_published_or_own" on lessons to public;
alter policy "assignments_read" on assignments to public;
alter policy "activities_read_published_or_own" on activities to public;

commit;
