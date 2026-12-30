-- Undo of 0041_automatic_coach_approval.sql. Coaches already approved stay approved; only the record of who
-- decided is lost. The history of the switch stays in platform_settings_history.
drop function if exists check_coach_approval(uuid);
drop trigger if exists trg_stamp_teacher_approval on teacher_profiles;
drop function if exists stamp_teacher_approval();
alter table teacher_profiles drop column if exists approval_source;
delete from platform_settings where key = 'coach_approval_automatic';
alter table platform_settings drop constraint if exists coach_approval_automatic_valid;
