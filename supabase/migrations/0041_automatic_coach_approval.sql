-- Modern Talent Hub: automatic approval of new coaches and teachers, beside manual approval.
-- Run after 0040_revision_automatic_approval.sql.
--
-- Manual stays the rule until an administrator turns this on at /admin/teachers (platform_settings key
-- 'coach_approval_automatic'; who changed it and when is kept in platform_settings_history).
--
-- When on, a coach is approved without a person only if ALL of this is true:
--   * they registered after it was turned on (people already waiting still wait for a person)
--   * no administrator has ever approved or revoked them
--   * their email is confirmed and the age check says they are an adult
--   * their name, what they teach and their phone number are filled in, and no other coach has that phone number
-- Nothing here checks who a person really is. Students are not touched: they never wait for an administrator, and
-- the parent or guardian step for under-18s stays exactly as it is.

alter table platform_settings add constraint coach_approval_automatic_valid check (
  key <> 'coach_approval_automatic' or jsonb_typeof(value) = 'boolean'
);

-- Who made the latest decision: a person, or the app. Null: no decision since this migration.
alter table teacher_profiles add column approval_source text check (approval_source in ('person', 'automatic'));

create function stamp_teacher_approval()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.approved is distinct from old.approved then
    new.approval_source := case when current_setting('mth.automatic_approval', true) = 'on' then 'automatic' else 'person' end;
  else
    new.approval_source := old.approval_source; -- can't be written by hand
  end if;
  return new;
end;
$$;
create trigger trg_stamp_teacher_approval before update on teacher_profiles
  for each row execute function stamp_teacher_approval();

-- Is this coach approved? Approves them first if automatic approval is on and they qualify.
create function check_coach_approval(p_teacher uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_since timestamptz;
begin
  -- "for share": turning the switch off waits for this, and nothing is approved after it is off.
  select updated_at into v_since from platform_settings
   where key = 'coach_approval_automatic' and value = 'true'::jsonb for share;
  if found then
    perform set_config('mth.automatic_approval', 'on', true);
    update teacher_profiles t set approved = true
      from profiles p, auth.users u, age_records a
     where t.profile_id = p_teacher and p.id = t.profile_id and u.id = p.id and a.profile_id = p.id
       and not t.approved and t.approval_source is null
       and p.role = 'teacher' and p.created_at >= v_since
       and u.email_confirmed_at is not null
       and a.consent_status = 'not_required'
       and length(trim(p.full_name)) >= 3 and length(trim(coalesce(t.specialty, ''))) >= 2
       and length(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g')) >= 9
       and not exists (
         select 1 from profiles o join teacher_profiles ot on ot.profile_id = o.id
          where o.id <> p.id and right(regexp_replace(coalesce(o.phone, ''), '\D', '', 'g'), 9) = right(regexp_replace(p.phone, '\D', '', 'g'), 9));
    perform set_config('mth.automatic_approval', 'off', true);
  end if;
  return coalesce((select approved from teacher_profiles where profile_id = p_teacher), false);
end;
$$;

-- Only the server may ask.
revoke all on function stamp_teacher_approval() from public, anon, authenticated, service_role;
revoke all on function check_coach_approval(uuid) from public, anon, authenticated;
grant execute on function check_coach_approval(uuid) to service_role;
