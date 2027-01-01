-- Undoes 0043_archive_activities.sql. Archived activities go back to being ordinary drafts; nothing is deleted.
-- Put the earlier website back first.

begin;

alter table activities drop constraint if exists activities_archived_is_draft;
alter table activities drop column if exists archived_at;

commit;
