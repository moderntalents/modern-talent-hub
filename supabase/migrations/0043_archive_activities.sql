-- Archiving an activity draft.
--
-- A draft that students have used can't be deleted, because their enrolments, payments and progress notes would go
-- with it. Its coach can now archive it instead: it leaves their main list, and everything in it is kept.
--
-- This adds one empty column and one rule: only a draft can be archived, so an archived activity is always hidden
-- from students and has to be brought back before it can be published. Who may read or change an activity stays as
-- it was (its own coach and administrators). No existing row changes. Safe to run more than once.
-- Undo with supabase/rollback/0043_archive_activities_rollback.sql.

begin;

alter table activities add column if not exists archived_at timestamptz;

alter table activities drop constraint if exists activities_archived_is_draft;
alter table activities add constraint activities_archived_is_draft check (archived_at is null or status = 'draft');

commit;
