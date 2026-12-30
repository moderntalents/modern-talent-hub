-- Undoes 0042_hubs_and_communities.sql. Run by hand, only if needed, and only after the website is back on the earlier
-- release. It stops, changing nothing, if anyone has started paying for a hub, so no payment record is ever lost.
-- Everything else in the section (hubs, members, messages) is deleted. Files in the "hub-files" bucket have to be
-- deleted in the Supabase dashboard first (Storage → hub-files); if any are left, the empty bucket simply stays.
begin;

do $$ begin
  if exists (select 1 from subscriptions where hub_id is not null) then
    raise exception 'Some hubs have enrolments with payments, so this can''t be undone automatically.';
  end if;
end $$;

drop trigger trg_hub_member_paid on subscriptions;
drop trigger trg_hub_guard_enrolments on subscriptions;
alter table subscriptions
  drop constraint subscriptions_one_parent,
  drop constraint subscriptions_student_id_hub_id_key,
  drop column hub_id,
  add constraint subscriptions_one_parent check ((activity_id is null) <> (lesson_id is null));

-- Private messages go back to activities only (0011, word for word, with the search path 0031 gave it).
create or replace function messaging_active_subscription(p_student uuid, p_teacher uuid, p_activity uuid default null)
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
    from subscriptions s
    join activities a on a.id = s.activity_id
    where s.student_id = p_student
      and s.teacher_id = p_teacher
      and a.teacher_id = p_teacher
      and (p_activity is null or s.activity_id = p_activity)
      and s.status = 'active'
      and (s.current_period_end is null or s.current_period_end > now())
  );
$$;

delete from video_streams where bucket = 'hub-files';
alter table video_streams
  drop constraint video_streams_bucket_check,
  add constraint video_streams_bucket_check check (bucket in ('lesson-materials', 'activity-materials'));

delete from live_sessions where hub_id is not null;
alter table live_sessions
  drop constraint live_sessions_one_parent,
  drop constraint live_sessions_kind_check,
  drop column hub_id,
  add constraint live_sessions_kind_check check (kind in ('lesson', 'activity')),
  add constraint live_sessions_one_parent check (
    (kind = 'lesson' and lesson_id is not null and activity_id is null)
    or (kind = 'activity' and activity_id is not null and lesson_id is null)
  );

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as name from pg_proc p
    where p.pronamespace = 'public'::regnamespace and (p.proname like 'hub\_%' or p.proname in ('guard_hub_enrolments', 'activate_paid_hub_member'))
  loop execute format('drop function %s cascade', f.name); end loop;
end $$;

drop table hub_events, hub_reports, hub_posts, hub_consents, hub_members, hub_materials, hub_sessions, hubs, hub_categories;

commit;
