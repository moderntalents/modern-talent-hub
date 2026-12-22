-- Modern Talent Hub — "Love" and "Follow" on teacher/coach profiles.
-- Run after 0032_payment_review_and_recovery.sql, BEFORE releasing the code that uses it. Safe to run more
-- than once. Adds one table and two functions; changes no existing table, function or record.
--
-- One row = one person loves (or follows) one teacher/coach. The rules live here, so no request can get
-- around them:
--   * one love and one follow per person per coach: the primary key;
--   * nobody can love or follow themselves: a check on the table;
--   * totals are counted from the rows every time, so they can't drift away from the truth;
--   * only a student who may find that coach today can use the buttons: the same student_directory() rule
--     (0021, 0023) that decides whether they can open the profile at all;
--   * browsers can't read or write any of it. The server calls the functions below with the id from the
--     person's login session. Many users are children, so who loved or followed a coach is never shown: the
--     functions return totals, and the asking person's own two answers.

create table if not exists coach_reactions (
  profile_id uuid not null references profiles(id) on delete cascade,
  coach_id uuid not null references profiles(id) on delete cascade,
  kind text not null check (kind in ('love', 'follow')),
  created_at timestamptz not null default now(),
  primary key (profile_id, coach_id, kind),
  constraint coach_reactions_not_self check (profile_id <> coach_id)
);

create index if not exists coach_reactions_coach_idx on coach_reactions (coach_id, kind);

-- No policies on purpose: with row-level security on, that means no access except through the server.
alter table coach_reactions enable row level security;
revoke all on table coach_reactions from public, anon, authenticated;

-- {"loves": 24, "follows": 10, "loved": true, "following": false} — or null if this student may not find this coach.
create or replace function coach_reaction_summary(p_student uuid, p_coach uuid)
returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'loves', count(*) filter (where r.kind = 'love'),
    'follows', count(*) filter (where r.kind = 'follow'),
    'loved', coalesce(bool_or(r.kind = 'love' and r.profile_id = p_student), false),
    'following', coalesce(bool_or(r.kind = 'follow' and r.profile_id = p_student), false)
  )
  from coach_reactions r
  where r.coach_id = p_coach
  having p_coach is not null
     and exists (select 1 from student_directory(p_student => p_student, p_limit => 1, p_teacher => p_coach));
$$;

-- Turns this student's love/follow on or off and returns the new summary (null if they may not find this
-- coach). It says what the answer should BE rather than "switch it", so a double click or a repeated request
-- changes nothing the second time.
create or replace function set_coach_reaction(p_student uuid, p_coach uuid, p_kind text, p_on boolean)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_on is null or p_kind is null or p_kind not in ('love', 'follow') then
    raise exception 'Unknown reaction.';
  end if;
  if p_coach is null
     or not exists (select 1 from student_directory(p_student => p_student, p_limit => 1, p_teacher => p_coach)) then
    return null;
  end if;

  if p_on then
    insert into coach_reactions (profile_id, coach_id, kind) values (p_student, p_coach, p_kind)
    on conflict do nothing;
  else
    delete from coach_reactions where profile_id = p_student and coach_id = p_coach and kind = p_kind;
  end if;
  return coach_reaction_summary(p_student, p_coach);
end;
$$;

revoke all on function coach_reaction_summary(uuid, uuid) from public, anon, authenticated;
revoke all on function set_coach_reaction(uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function coach_reaction_summary(uuid, uuid) to service_role;
grant execute on function set_coach_reaction(uuid, uuid, text, boolean) to service_role;
