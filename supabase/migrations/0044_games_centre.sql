-- Modern Talent Hub: the free Games Centre (Chess and Ludo between students).
-- Run after 0043_archive_activities.sql and BEFORE the website release that uses it: the website already running keeps
-- working with it.
--
-- What it adds: tables and functions whose names start with "game_", and nothing else. No existing table, row, function,
-- rule or permission is changed. There is no price, payment, wallet or coin anywhere in it.
--   * game_settings       one row: whether games and calls are on, which only administrators change
--   * game_rooms          a private room. The server saves the match here; `version` stops two moves landing at once
--   * game_players        who is in the room
--   * game_invites        private links (only a one-way hash of the secret is stored) and challenges to earlier opponents
--   * game_matches, game_match_players   finished matches and results
--   * game_call_members, game_signals    who is in the room's call, and the short-lived messages that connect their
--                         devices to each other. Sound and pictures never pass through or stay on our servers.
--   * game_call_consents  a parent or guardian's answer about calls, for under-18s
--   * game_reports, game_restrictions, game_avoid, game_events   safety: reports, limits set by administrators, players
--                         someone doesn't want to meet again, and a record of administrators' decisions
--
-- Security model: browsers can't touch any of these tables (no policies, no privileges). Everything goes through the
-- functions below, which only the server may call, with the person's id taken from their login. Refusals meant for the
-- person to read are raised as 'games:<message>'. The one thing a browser may do directly is listen for the empty
-- "something changed" notice of a room it is in.
--
-- Who may play: student accounts that have finished the age check (and, under 18, whose guardian approved the account).
-- Adults and under-18s are never in the same room. Under-18s may join calls only with a guardian's yes for calls.
--
-- Undo with supabase/rollback/0044_games_centre_rollback.sql.

begin;

-- ------------------------------------------------------------
-- 1. Tables
-- ------------------------------------------------------------

create table game_settings (
  only_row boolean primary key default true check (only_row),
  games_on boolean not null default true,
  calls_on boolean not null default true,
  minors_calls_on boolean not null default true, -- even when on, each under-18 also needs a guardian's yes
  updated_at timestamptz not null default now()
);
insert into game_settings default values;

create table game_rooms (
  id uuid primary key default gen_random_uuid(),
  game text not null check (game in ('chess', 'ludo')),
  host_id uuid references profiles(id) on delete set null,
  adults boolean not null, -- a room is for adults or for under-18s, never both
  max_players int not null check (case game when 'chess' then max_players = 2 else max_players between 2 and 4 end),
  options jsonb not null default '{}',
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'finished', 'closed')),
  round int not null default 0,
  version int not null default 0,
  state jsonb,
  result jsonb,
  started_at timestamptz,
  active_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index game_rooms_active_idx on game_rooms (active_at) where status <> 'closed';

create table game_players (
  room_id uuid not null references game_rooms(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  seat int not null check (seat between 0 and 3),
  seen_at timestamptz not null default now(),
  left_at timestamptz,
  rematch boolean not null default false,
  reaction text,
  reaction_at timestamptz,
  primary key (room_id, profile_id)
);
create unique index game_players_seat_key on game_players (room_id, seat) where left_at is null;
create index game_players_profile_idx on game_players (profile_id);

create table game_invites (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references game_rooms(id) on delete cascade,
  created_by uuid not null references profiles(id) on delete cascade,
  token_hash text unique,
  to_profile uuid references profiles(id) on delete cascade,
  expires_at timestamptz not null,
  answered text check (answered in ('accepted', 'declined')),
  created_at timestamptz not null default now(),
  constraint game_invite_link_or_person check ((token_hash is null) <> (to_profile is null))
);
create index game_invites_room_idx on game_invites (room_id);
create index game_invites_to_idx on game_invites (to_profile) where to_profile is not null;

create table game_matches (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references game_rooms(id) on delete set null,
  game text not null,
  round int not null,
  reason text not null,
  moves jsonb not null,
  started_at timestamptz not null,
  ended_at timestamptz not null default now(),
  unique (room_id, round)
);
create table game_match_players (
  match_id uuid not null references game_matches(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  seat int not null,
  outcome text not null check (outcome in ('win', 'loss', 'draw')),
  place int not null,
  primary key (match_id, profile_id)
);
create index game_match_players_profile_idx on game_match_players (profile_id);

create table game_call_members (
  room_id uuid not null references game_rooms(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  session uuid not null unique, -- one per device and per join
  muted boolean not null default false,
  camera boolean not null default false,
  seen_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  primary key (room_id, profile_id)
);
create table game_signals (
  id bigint generated always as identity primary key,
  from_session uuid not null references game_call_members(session) on delete cascade,
  to_session uuid not null references game_call_members(session) on delete cascade,
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index game_signals_to_idx on game_signals (to_session, id);
create index game_signals_from_idx on game_signals (from_session);

create table game_call_consents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  guardian_email text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  decision text check (decision in ('audio', 'video', 'declined')),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index game_call_consents_profile_idx on game_call_consents (profile_id);

create table game_reports (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references game_rooms(id) on delete set null,
  game text not null,
  reporter_id uuid not null references profiles(id) on delete cascade,
  reported_id uuid not null references profiles(id) on delete cascade,
  reason text not null check (reason in ('safety', 'bullying', 'inappropriate', 'contact', 'cheating', 'other')),
  details text check (length(details) <= 1000),
  in_call boolean not null default false,
  outcome text check (outcome in ('no_action', 'calls_stopped', 'games_stopped')), -- null: open
  resolved_by uuid references profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index game_reports_open_idx on game_reports (created_at) where outcome is null;
create index game_reports_reported_idx on game_reports (reported_id);
create unique index game_reports_once on game_reports (room_id, reporter_id, reported_id) where outcome is null;

create table game_restrictions (
  profile_id uuid primary key references profiles(id) on delete cascade,
  games boolean not null default false, -- may not play at all
  calls boolean not null default false, -- may play, but not join calls
  updated_at timestamptz not null default now()
);
create table game_avoid (
  profile_id uuid not null references profiles(id) on delete cascade,
  avoided_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, avoided_id),
  check (profile_id <> avoided_id)
);
create index game_avoid_avoided_idx on game_avoid (avoided_id);

create table game_events (
  id bigint generated always as identity primary key,
  actor_id uuid references profiles(id) on delete set null,
  about_id uuid references profiles(id) on delete cascade,
  action text not null,
  created_at timestamptz not null default now()
);
create index game_events_about_idx on game_events (about_id);

do $$
declare t text;
begin
  foreach t in array array['game_settings','game_rooms','game_players','game_invites','game_matches','game_match_players','game_call_members',
    'game_signals','game_call_consents','game_reports','game_restrictions','game_avoid','game_events'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on table %I from public, anon, authenticated', t);
  end loop;
end $$;

-- ------------------------------------------------------------
-- 2. Helpers
-- ------------------------------------------------------------

/* Under 18 today, in Kenya. Unknown counts as under 18. */
create function game_is_minor(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select a.date_of_birth > ((now() at time zone 'Africa/Nairobi')::date - interval '18 years')
    from public.age_records a where a.profile_id = p_user), true);
$$;

/* Only a first name is ever shown to other players. */
create function game_first_name(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(left(nullif(split_part(trim(p.full_name), ' ', 1), ''), 20), 'Player') from public.profiles p where p.id = p_user;
$$;

/* Why this person may not play, or null if they may. */
create function game_refusal(p_user uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce((select p.role::text = 'student' from public.profiles p where p.id = p_user), false) then
    return 'Games are for student accounts.';
  end if;
  if not public.age_cleared(p_user) then return 'Please finish setting up your account first.'; end if;
  if not (select s.games_on from public.game_settings s) then return 'Games are switched off at the moment.'; end if;
  if exists (select 1 from public.game_restrictions r where r.profile_id = p_user and r.games) then
    return 'An administrator has stopped games on your account. Write to us if you think this is a mistake.';
  end if;
  return null;
end $$;

create function game_check(p_user uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare v text := public.game_refusal(p_user);
begin
  if v is not null then raise exception 'games:%', v; end if;
end $$;

/* What calls this person may join: 'video', 'audio', or why not ('off', 'stopped', 'ask', 'asked', 'declined'). */
create function game_call_right(p_user uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_settings public.game_settings;
  v_decision text;
begin
  select * into v_settings from public.game_settings;
  if not v_settings.calls_on then return 'off'; end if;
  if exists (select 1 from public.game_restrictions r where r.profile_id = p_user and (r.calls or r.games)) then return 'stopped'; end if;
  if not public.game_is_minor(p_user) then return 'video'; end if;
  if not v_settings.minors_calls_on then return 'off'; end if;
  select c.decision into v_decision from public.game_call_consents c
    where c.profile_id = p_user and c.decision is not null order by c.decided_at desc, c.created_at desc limit 1;
  if v_decision is not null then return v_decision; end if;
  if exists (select 1 from public.game_call_consents c where c.profile_id = p_user and c.decision is null and c.expires_at > now()) then
    return 'asked';
  end if;
  return 'ask';
end $$;

/* Tells the browsers in a room to look again. It carries nothing at all, and the game works without it. */
create function game_ping(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    execute 'select realtime.send($1, $2, $3, true)' using '{}'::jsonb, 'changed', 'game:' || p_room::text;
  end if;
exception when others then
  raise warning 'game_ping: %', sqlerrm;
end $$;

/* The room, locked for a change, if this person is in it. */
create function game_room_for(p_user uuid, p_room uuid) returns public.game_rooms
language plpgsql security definer set search_path = '' as $$
declare v public.game_rooms;
begin
  perform public.game_check(p_user);
  select r.* into v from public.game_rooms r where r.id = p_room for update;
  if v.id is null or not exists (select 1 from public.game_players p where p.room_id = p_room and p.profile_id = p_user and p.left_at is null) then
    raise exception 'games:You are not in this room.';
  end if;
  if v.status = 'closed' then raise exception 'games:This room has been closed.'; end if;
  return v;
end $$;

/* May these two meet in a room? */
create function game_may_meet(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.game_is_minor(p_a) = public.game_is_minor(p_b)
    and not exists (select 1 from public.game_avoid x where (x.profile_id = p_a and x.avoided_id = p_b) or (x.profile_id = p_b and x.avoided_id = p_a));
$$;

/* Tidies up as it goes, so no timer is needed: old call messages, people who dropped out of calls, forgotten rooms. */
create function game_tidy() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.game_call_members m where m.seen_at < now() - interval '2 minutes';
  delete from public.game_signals s where s.created_at < now() - interval '3 minutes';
  update public.game_rooms r set status = 'closed', version = r.version + 1
    where r.status <> 'closed' and r.active_at < now() - interval '24 hours';
  delete from public.game_invites i where i.expires_at < now() - interval '7 days';
end $$;

-- ------------------------------------------------------------
-- 3. Rooms and invitations
-- ------------------------------------------------------------

create function game_create(p_user uuid, p_game text, p_max int, p_options jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform public.game_check(p_user);
  perform public.game_tidy();
  perform 1 from public.profiles p where p.id = p_user for update; -- one at a time, so the limit holds
  if (select count(*) from public.game_rooms r where r.host_id = p_user and r.status in ('waiting', 'playing')
      and exists (select 1 from public.game_players g where g.room_id = r.id and g.profile_id = p_user and g.left_at is null)) >= 5 then
    raise exception 'games:You have five open rooms already. Leave one first.';
  end if;
  insert into public.game_rooms (game, host_id, adults, max_players, options)
    values (p_game, p_user, not public.game_is_minor(p_user), p_max, coalesce(p_options, '{}'::jsonb)) returning id into v_id;
  insert into public.game_players (room_id, profile_id, seat) values (v_id, p_user, 0);
  return v_id;
end $$;

create function game_seat(p_user uuid, p_room uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_room public.game_rooms;
  v_seat int;
begin
  select r.* into v_room from public.game_rooms r where r.id = p_room for update;
  if exists (select 1 from public.game_players p where p.room_id = p_room and p.profile_id = p_user and p.left_at is null) and v_room.status <> 'closed' then
    return p_room; -- already in: opening the link again just goes back to the room
  end if;
  if v_room.id is null or v_room.status = 'closed' then raise exception 'games:This room has been closed.'; end if;
  if v_room.status <> 'waiting' then raise exception 'games:This game has already started.'; end if;
  if exists (select 1 from public.game_players p where p.room_id = p_room and p.left_at is null and not public.game_may_meet(p_user, p.profile_id))
     or v_room.adults = public.game_is_minor(p_user) then
    -- The same words for every reason, so nobody learns another player's age or that they were blocked.
    raise exception 'games:You can''t join this room. Under-18s and adults play in separate rooms.';
  end if;
  -- In Ludo the second player sits opposite the first.
  select s.seat into v_seat from unnest(case v_room.game when 'ludo' then array[0, 2, 1, 3] else array[0, 1] end) with ordinality s(seat, n)
    where s.n <= v_room.max_players
      and not exists (select 1 from public.game_players p where p.room_id = p_room and p.left_at is null and p.seat = s.seat)
    order by s.n limit 1;
  if v_seat is null then raise exception 'games:This room is full.'; end if;
  insert into public.game_players (room_id, profile_id, seat) values (p_room, p_user, v_seat)
    on conflict (room_id, profile_id) do update set seat = excluded.seat, left_at = null, seen_at = now(), rematch = false, reaction = null;
  update public.game_rooms r set version = r.version + 1, active_at = now() where r.id = p_room;
  perform public.game_ping(p_room);
  return p_room;
end $$;

create function game_invite_new(p_user uuid, p_room uuid, p_token_hash text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_room public.game_rooms := public.game_room_for(p_user, p_room);
  v_until timestamptz := now() + interval '24 hours';
begin
  if v_room.status <> 'waiting' then raise exception 'games:This game has already started.'; end if;
  if (select count(*) from public.game_invites i where i.room_id = p_room) >= 20 then
    raise exception 'games:You have made many links for this room. Please use the last one, or open a new room.';
  end if;
  insert into public.game_invites (room_id, created_by, token_hash, expires_at) values (p_room, p_user, p_token_hash, v_until);
  return v_until;
end $$;

/* Cancels every link of a room that has not been used. */
create function game_invite_cancel(p_user uuid, p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.game_room_for(p_user, p_room);
  update public.game_invites i set expires_at = now() where i.room_id = p_room and i.token_hash is not null and i.expires_at > now();
end $$;

/* What anyone holding a link may know: which game it is, and whether the link still works. Never who sent it. */
create function game_invite_peek(p_token_hash text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('game', r.game, 'open', i.expires_at > now() and r.status = 'waiting' and s.games_on)
  from public.game_invites i join public.game_rooms r on r.id = i.room_id cross join public.game_settings s where i.token_hash = p_token_hash;
$$;

create function game_join(p_user uuid, p_token_hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_invite public.game_invites;
begin
  perform public.game_check(p_user);
  select i.* into v_invite from public.game_invites i where i.token_hash = p_token_hash;
  if v_invite.id is null then raise exception 'games:This invitation isn''t valid.'; end if;
  -- Someone already in the room may use the link to come back, even after it has expired.
  if v_invite.expires_at <= now() and not exists (select 1 from public.game_players p
      where p.room_id = v_invite.room_id and p.profile_id = p_user and p.left_at is null) then
    raise exception 'games:This invitation has expired. Ask your friend for a new one.';
  end if;
  return public.game_seat(p_user, v_invite.room_id);
end $$;

/* Challenging someone by name is possible only with a player you have already finished a match with. */
create function game_challenge(p_user uuid, p_room uuid, p_opponent uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_room public.game_rooms := public.game_room_for(p_user, p_room);
begin
  if v_room.status <> 'waiting' then raise exception 'games:This game has already started.'; end if;
  if p_opponent = p_user or not public.game_may_meet(p_user, p_opponent) or public.game_refusal(p_opponent) is not null
     or not exists (select 1 from public.game_match_players a join public.game_match_players b on b.match_id = a.match_id
       where a.profile_id = p_user and b.profile_id = p_opponent) then
    raise exception 'games:You can''t challenge this player.';
  end if;
  if exists (select 1 from public.game_invites i where i.room_id = p_room and i.to_profile = p_opponent) then
    raise exception 'games:You have already challenged this player.';
  end if;
  if (select count(*) from public.game_invites i where i.created_by = p_user and i.to_profile = p_opponent and i.created_at > now() - interval '1 hour') >= 3 then
    raise exception 'games:You have challenged this player several times. Please wait a while.';
  end if;
  insert into public.game_invites (room_id, created_by, to_profile, expires_at) values (p_room, p_user, p_opponent, now() + interval '24 hours');
end $$;

create function game_answer(p_user uuid, p_invite uuid, p_accept boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_invite public.game_invites;
begin
  perform public.game_check(p_user);
  select i.* into v_invite from public.game_invites i where i.id = p_invite and i.to_profile = p_user for update;
  if v_invite.id is null or v_invite.answered is not null or v_invite.expires_at <= now() then
    raise exception 'games:This challenge is no longer open.';
  end if;
  if p_accept then perform public.game_seat(p_user, v_invite.room_id); end if;
  update public.game_invites i set answered = case when p_accept then 'accepted' else 'declined' end where i.id = p_invite;
  return case when p_accept then v_invite.room_id end;
end $$;

-- ------------------------------------------------------------
-- 4. Playing. The website's server applies the rules; the database makes sure that two changes never cross.
-- ------------------------------------------------------------

/* Everything one player's screen needs. Also notes that they are here. */
create function game_view(p_user uuid, p_room uuid, p_session uuid default null, p_after bigint default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_room public.game_rooms;
  v_in_call boolean := false;
begin
  perform public.game_check(p_user);
  update public.game_players p set seen_at = now() where p.room_id = p_room and p.profile_id = p_user and p.left_at is null;
  if not found then return null; end if;
  select r.* into v_room from public.game_rooms r where r.id = p_room;
  if p_session is not null then
    update public.game_call_members m set seen_at = now() where m.room_id = p_room and m.profile_id = p_user and m.session = p_session;
    v_in_call := found;
  end if;
  return jsonb_build_object(
    'id', v_room.id, 'game', v_room.game, 'status', v_room.status, 'round', v_room.round, 'version', v_room.version,
    'max_players', v_room.max_players, 'options', v_room.options, 'state', v_room.state, 'result', v_room.result,
    'now', floor(extract(epoch from clock_timestamp()) * 1000),
    'me', (select p.seat from public.game_players p where p.room_id = p_room and p.profile_id = p_user),
    'host', v_room.host_id is not distinct from p_user,
    'players', (select jsonb_agg(jsonb_build_object(
        'id', p.profile_id, 'seat', p.seat, 'name', public.game_first_name(p.profile_id), 'host', v_room.host_id is not distinct from p.profile_id,
        'online', p.left_at is null and p.seen_at > now() - interval '35 seconds', 'left', p.left_at is not null, 'rematch', p.rematch,
        'reaction', case when p.reaction_at > now() - interval '8 seconds' then p.reaction end) order by p.seat, p.left_at nulls first)
      from public.game_players p where p.room_id = p_room
        -- someone who left before the match began is simply gone
        and (p.left_at is null or (v_room.state is not null and p.left_at >= v_room.started_at))),
    'call', jsonb_build_object(
      'right', public.game_call_right(p_user),
      'members', (select coalesce(jsonb_agg(jsonb_build_object('session', m.session, 'id', m.profile_id, 'muted', m.muted, 'camera', m.camera) order by m.joined_at), '[]'::jsonb)
        from public.game_call_members m where m.room_id = p_room and m.seen_at > now() - interval '40 seconds'),
      'signals', case when v_in_call then (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'from', s.from_session, 'data', s.payload) order by s.id), '[]'::jsonb)
        from public.game_signals s where s.to_session = p_session and s.id > p_after) else '[]'::jsonb end));
end $$;

/* The room as the server needs it to apply a rule: the whole saved match, and the seats in play. */
create function game_load(p_user uuid, p_room uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.game_check(p_user);
  return (select jsonb_build_object('game', r.game, 'status', r.status, 'round', r.round, 'version', r.version, 'options', r.options, 'state', r.state,
      'max_players', r.max_players, 'seat', me.seat, 'host', r.host_id is not distinct from p_user, 'now', floor(extract(epoch from clock_timestamp()) * 1000),
      'seats', (select jsonb_agg(jsonb_build_object('seat', p.seat, 'rematch', p.rematch) order by p.seat) from public.game_players p where p.room_id = r.id and p.left_at is null))
    from public.game_rooms r join public.game_players me on me.room_id = r.id and me.profile_id = p_user and me.left_at is null
    where r.id = p_room);
end $$;

/* Starts a match (the first, or a rematch) if nothing has changed since the server looked. */
create function game_begin(p_user uuid, p_room uuid, p_version int, p_state jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_room public.game_rooms := public.game_room_for(p_user, p_room);
begin
  if v_room.version <> p_version then return false; end if;
  if v_room.status = 'playing' then raise exception 'games:This game has already started.'; end if;
  if v_room.status = 'waiting' and v_room.host_id is distinct from p_user then raise exception 'games:The player who opened the room starts the game.'; end if;
  if (select count(*) from public.game_players p where p.room_id = p_room and p.left_at is null) < 2 then
    raise exception 'games:You need at least one more player.';
  end if;
  if v_room.status = 'finished' and exists (select 1 from public.game_players p where p.room_id = p_room and p.left_at is null and not p.rematch) then
    raise exception 'games:Everyone must agree to play again.';
  end if;
  update public.game_rooms r set status = 'playing', round = r.round + 1, version = r.version + 1, state = p_state, result = null, started_at = now(), active_at = now()
    where r.id = p_room;
  update public.game_players p set rematch = false, reaction = null where p.room_id = p_room;
  update public.game_invites i set expires_at = least(i.expires_at, now()) where i.room_id = p_room;
  perform public.game_ping(p_room);
  return true;
end $$;

/* Saves what the referee decided, if nothing has changed since. Every finished match is kept with its results. */
create function game_save(p_room uuid, p_version int, p_state jsonb, p_result jsonb, p_moves jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_room public.game_rooms;
  v_match uuid;
begin
  select r.* into v_room from public.game_rooms r where r.id = p_room for update;
  if v_room.id is null or v_room.version <> p_version or v_room.status <> 'playing' then return false; end if;
  update public.game_rooms r set state = p_state, result = p_result, version = r.version + 1, active_at = now(),
    status = case when p_result is null then 'playing' else 'finished' end where r.id = p_room;
  if p_result is not null then
    insert into public.game_matches (room_id, game, round, reason, moves, started_at)
      values (p_room, v_room.game, v_room.round, p_result->>'reason', p_moves, v_room.started_at) returning id into v_match;
    insert into public.game_match_players (match_id, profile_id, seat, outcome, place)
      select v_match, p.profile_id, p.seat, x.value->>'outcome', (x.value->>'place')::int
      from jsonb_array_elements(p_result->'players') x
      join lateral (select g.profile_id, g.seat from public.game_players g where g.room_id = p_room and g.seat = (x.value->>'seat')::int
        order by g.left_at desc nulls first limit 1) p on true;
  end if;
  perform public.game_ping(p_room);
  return true;
end $$;

/* Leaves the room. During a match the server has already counted it as resigning. */
create function game_leave(p_user uuid, p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_room public.game_rooms;
  v_left int;
begin
  select r.* into v_room from public.game_rooms r where r.id = p_room for update;
  delete from public.game_call_members m where m.room_id = p_room and m.profile_id = p_user;
  update public.game_players p set left_at = now(), rematch = false where p.room_id = p_room and p.profile_id = p_user and p.left_at is null;
  if not found then return; end if;
  select count(*) into v_left from public.game_players p where p.room_id = p_room and p.left_at is null;
  update public.game_rooms r set version = r.version + 1,
    status = case when r.status = 'closed' or v_left = 0 or (r.status = 'waiting' and r.host_id = p_user) then 'closed' else r.status end
    where r.id = p_room;
  perform public.game_ping(p_room);
end $$;

create function game_want_rematch(p_user uuid, p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_room public.game_rooms := public.game_room_for(p_user, p_room);
begin
  if v_room.status <> 'finished' then raise exception 'games:Finish this game first.'; end if;
  if (select count(*) from public.game_players p where p.room_id = p_room and p.left_at is null) < 2 then
    raise exception 'games:The other player has left. Open a new room to play again.';
  end if;
  update public.game_players p set rematch = true where p.room_id = p_room and p.profile_id = p_user;
  update public.game_rooms r set version = r.version + 1, active_at = now() where r.id = p_room;
  perform public.game_ping(p_room);
end $$;

/* A ready-made friendly phrase. There is no free typing between players. */
create function game_react(p_user uuid, p_room uuid, p_reaction text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.game_room_for(p_user, p_room);
  if p_reaction !~ '^[a-z_]{2,20}$' then raise exception 'games:That can''t be sent.'; end if;
  update public.game_players p set reaction = p_reaction, reaction_at = now()
    where p.room_id = p_room and p.profile_id = p_user and (p.reaction_at is null or p.reaction_at < now() - interval '2 seconds');
  if found then perform public.game_ping(p_room); end if;
end $$;

/* The Games Centre's first page. */
create function game_home(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_no text := public.game_refusal(p_user);
begin
  if v_no is not null then return jsonb_build_object('refusal', v_no); end if;
  perform public.game_tidy();
  return jsonb_build_object(
    'refusal', null,
    'call_right', public.game_call_right(p_user),
    'rooms', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'game', r.game, 'status', r.status,
        'with', (select coalesce(jsonb_agg(public.game_first_name(o.profile_id) order by o.seat), '[]'::jsonb) from public.game_players o
          where o.room_id = r.id and o.left_at is null and o.profile_id <> p_user)) order by r.active_at desc), '[]'::jsonb)
      from public.game_rooms r join public.game_players p on p.room_id = r.id and p.profile_id = p_user and p.left_at is null
      where r.status in ('waiting', 'playing') or (r.status = 'finished' and r.active_at > now() - interval '30 minutes')),
    'challenges', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'game', r.game, 'from', public.game_first_name(i.created_by)) order by i.created_at desc), '[]'::jsonb)
      from public.game_invites i join public.game_rooms r on r.id = i.room_id
      where i.to_profile = p_user and i.answered is null and i.expires_at > now() and r.status = 'waiting' and public.game_may_meet(p_user, i.created_by)),
    'opponents', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', public.game_first_name(x.id)) order by x.last desc), '[]'::jsonb)
      from (select b.profile_id as id, max(m.ended_at) as last from public.game_match_players a
          join public.game_match_players b on b.match_id = a.match_id and b.profile_id <> a.profile_id
          join public.game_matches m on m.id = a.match_id
        where a.profile_id = p_user and public.game_may_meet(p_user, b.profile_id) and public.game_refusal(b.profile_id) is null
        group by b.profile_id order by last desc limit 12) x),
    'history', (select coalesce(jsonb_agg(h.item order by h.ended_at desc), '[]'::jsonb) from (
        select m.ended_at, jsonb_build_object('id', m.id, 'game', m.game, 'reason', m.reason, 'outcome', me.outcome, 'place', me.place, 'ended_at', m.ended_at,
          'players', (select count(*) from public.game_match_players o where o.match_id = m.id),
          'with', (select coalesce(jsonb_agg(public.game_first_name(o.profile_id) order by o.seat), '[]'::jsonb) from public.game_match_players o
            where o.match_id = m.id and o.profile_id <> p_user)) as item
        from public.game_matches m join public.game_match_players me on me.match_id = m.id and me.profile_id = p_user
        order by m.ended_at desc limit 20) h),
    'totals', (select coalesce(jsonb_object_agg(t.game, t.n), '{}'::jsonb) from (
        select m.game, jsonb_build_object('win', count(*) filter (where me.outcome = 'win'), 'draw', count(*) filter (where me.outcome = 'draw'), 'loss', count(*) filter (where me.outcome = 'loss')) as n
        from public.game_matches m join public.game_match_players me on me.match_id = m.id and me.profile_id = p_user group by m.game) t));
end $$;

/* One finished match, for someone who played in it. */
create function game_match_view(p_user uuid, p_match uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.game_check(p_user);
  return (select jsonb_build_object('id', m.id, 'game', m.game, 'reason', m.reason, 'moves', m.moves, 'ended_at', m.ended_at, 'me', me.seat,
      'players', (select jsonb_agg(jsonb_build_object('seat', o.seat, 'name', public.game_first_name(o.profile_id), 'outcome', o.outcome, 'place', o.place) order by o.place, o.seat)
        from public.game_match_players o where o.match_id = m.id))
    from public.game_matches m join public.game_match_players me on me.match_id = m.id and me.profile_id = p_user where m.id = p_match);
end $$;

-- ------------------------------------------------------------
-- 5. Calls
-- ------------------------------------------------------------

create function game_call_join(p_user uuid, p_room uuid, p_session uuid, p_camera boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_room public.game_rooms := public.game_room_for(p_user, p_room);
  v_right text := public.game_call_right(p_user);
begin
  if v_right not in ('audio', 'video') then raise exception 'games:You can''t join calls at the moment.'; end if;
  if p_camera and v_right <> 'video' then raise exception 'games:Your parent or guardian allowed voice calls only.'; end if;
  if v_room.status = 'finished' and v_room.active_at < now() - interval '15 minutes' then
    raise exception 'games:This game is over. Play again to call.';
  end if;
  if (select count(*) from public.game_players p where p.room_id = p_room and p.left_at is null) < 2 then
    raise exception 'games:There is nobody else in the room yet.';
  end if;
  perform public.game_tidy();
  delete from public.game_call_members m where m.room_id = p_room and m.profile_id = p_user; -- a second device takes over
  insert into public.game_call_members (room_id, profile_id, session, camera) values (p_room, p_user, p_session, p_camera);
  perform public.game_ping(p_room);
end $$;

create function game_call_update(p_user uuid, p_room uuid, p_session uuid, p_muted boolean, p_camera boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.game_room_for(p_user, p_room);
  if p_camera and public.game_call_right(p_user) <> 'video' then raise exception 'games:Your parent or guardian allowed voice calls only.'; end if;
  update public.game_call_members m set muted = p_muted, camera = p_camera, seen_at = now() where m.room_id = p_room and m.profile_id = p_user and m.session = p_session;
  if not found then raise exception 'games:You are not in this call.'; end if;
  perform public.game_ping(p_room);
end $$;

create function game_call_leave(p_user uuid, p_room uuid, p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.game_call_members m where m.room_id = p_room and m.profile_id = p_user and m.session = p_session;
  if found then perform public.game_ping(p_room); end if;
end $$;

/* Passes one connection message from one device in the call to another in the SAME call. */
create function game_signal(p_user uuid, p_room uuid, p_from uuid, p_to uuid, p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.game_room_for(p_user, p_room);
  if public.game_call_right(p_user) not in ('audio', 'video') then raise exception 'games:You can''t join calls at the moment.'; end if;
  if not exists (select 1 from public.game_call_members m where m.room_id = p_room and m.profile_id = p_user and m.session = p_from) then
    raise exception 'games:You are not in this call.';
  end if;
  if not exists (select 1 from public.game_call_members m where m.room_id = p_room and m.session = p_to and m.session <> p_from) then return; end if; -- they have gone
  if pg_column_size(p_payload) > 30000 or (select count(*) from public.game_signals s where s.from_session = p_from) > 300 then
    raise exception 'games:The call could not be connected. Please leave it and try again.';
  end if;
  insert into public.game_signals (from_session, to_session, payload) values (p_from, p_to, p_payload);
  perform public.game_ping(p_room);
end $$;

-- A guardian's answer about calls. The links work like those of 0010 and 0042: only a hash is stored, for seven days.
create function game_consent_start(p_user uuid, p_token_hash text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_email text;
begin
  perform public.game_check(p_user);
  if public.game_call_right(p_user) not in ('ask', 'asked', 'declined', 'audio') or not public.game_is_minor(p_user) then
    raise exception 'games:No permission is needed at the moment.';
  end if;
  select a.guardian_email into v_email from public.age_records a where a.profile_id = p_user;
  if v_email is null then raise exception 'games:There is no parent or guardian on your account. Please write to us.'; end if;
  update public.game_call_consents c set expires_at = now() where c.profile_id = p_user and c.decision is null and c.expires_at > now();
  insert into public.game_call_consents (profile_id, guardian_email, token_hash, expires_at) values (p_user, v_email, p_token_hash, now() + interval '7 days');
  return v_email;
end $$;

create function game_consent_view(p_token_hash text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.game_call_consents;
begin
  select c.* into v from public.game_call_consents c where c.token_hash = p_token_hash;
  if v.id is null then return jsonb_build_object('state', 'invalid'); end if;
  -- The link of the newest answer keeps working, so that a parent can change their mind, or take a yes back, at any time.
  if v.decision is not null and exists (select 1 from public.game_call_consents n where n.profile_id = v.profile_id and n.decided_at > v.decided_at) then
    return jsonb_build_object('state', 'used');
  end if;
  if v.decision is null and v.expires_at <= now() then return jsonb_build_object('state', 'expired'); end if;
  return jsonb_build_object('state', 'open', 'answer', v.decision, 'child', (select p.full_name from public.profiles p where p.id = v.profile_id));
end $$;

create function game_consent_decide(p_token_hash text, p_decision text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.game_call_consents;
  v_state text := public.game_consent_view(p_token_hash)->>'state';
  v_room uuid;
begin
  if v_state <> 'open' then return v_state; end if;
  update public.game_call_consents c set decision = p_decision, decided_at = now()
    where c.token_hash = p_token_hash returning * into v;
  if v.id is null then return 'used'; end if;
  -- A smaller permission than before takes effect at once.
  if p_decision <> 'video' then
    for v_room in delete from public.game_call_members m where m.profile_id = v.profile_id returning m.room_id loop perform public.game_ping(v_room); end loop;
  end if;
  return p_decision;
end $$;

create function game_consent_cancel(p_token_hash text) returns void
language sql security definer set search_path = '' as $$
  delete from public.game_call_consents where token_hash = p_token_hash and decision is null;
$$;

-- ------------------------------------------------------------
-- 6. Safety
-- ------------------------------------------------------------

/* Reports a player from the same room, and (if wanted) never meets them again. Works even after games were stopped. */
create function game_report(p_user uuid, p_room uuid, p_reported uuid, p_reason text, p_details text, p_avoid boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_room public.game_rooms;
begin
  select r.* into v_room from public.game_rooms r where r.id = p_room;
  if p_reported = p_user or (select count(*) from public.game_players p where p.room_id = p_room and p.profile_id in (p_user, p_reported)) <> 2 then
    raise exception 'games:You can report players who were in your room.';
  end if;
  insert into public.game_reports (room_id, game, reporter_id, reported_id, reason, details, in_call)
    values (p_room, v_room.game, p_user, p_reported, p_reason, nullif(trim(p_details), ''),
      (select count(*) from public.game_call_members m where m.room_id = p_room and m.profile_id in (p_user, p_reported)) = 2)
    on conflict (room_id, reporter_id, reported_id) where outcome is null do update set reason = excluded.reason, details = coalesce(excluded.details, public.game_reports.details);
  if p_avoid then perform public.game_avoid_player(p_user, p_reported, true); end if;
end $$;

/* Blocks or unblocks a player you have shared a room with. They are not told. */
create function game_avoid_player(p_user uuid, p_other uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not p_on then
    delete from public.game_avoid x where x.profile_id = p_user and x.avoided_id = p_other;
    return;
  end if;
  if p_other = p_user or not exists (select 1 from public.game_players a join public.game_players b on b.room_id = a.room_id where a.profile_id = p_user and b.profile_id = p_other) then
    raise exception 'games:You can block players who were in your room.';
  end if;
  insert into public.game_avoid (profile_id, avoided_id) values (p_user, p_other) on conflict do nothing;
  -- A call between them ends now.
  delete from public.game_call_members m using public.game_players o
    where m.profile_id = p_user and o.room_id = m.room_id and o.profile_id = p_other;
end $$;

create function game_avoided(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.avoided_id, 'name', public.game_first_name(x.avoided_id)) order by x.created_at desc), '[]'::jsonb)
  from public.game_avoid x where x.profile_id = p_user;
$$;

create function game_admin_check(p_actor uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce((select p.role::text = 'admin' from public.profiles p where p.id = p_actor), false) then
    raise exception 'games:Only administrators can do this.';
  end if;
end $$;

create function game_admin_overview(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.game_admin_check(p_actor);
  return jsonb_build_object(
    'settings', (select to_jsonb(s) - 'only_row' from public.game_settings s),
    'reports', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'game', r.game, 'reason', r.reason, 'details', r.details, 'in_call', r.in_call, 'at', r.created_at,
        'reporter', (select p.full_name from public.profiles p where p.id = r.reporter_id), 'reported', (select p.full_name from public.profiles p where p.id = r.reported_id),
        'reported_id', r.reported_id, 'minor', public.game_is_minor(r.reported_id),
        'before', (select count(*) from public.game_reports o where o.reported_id = r.reported_id and o.id <> r.id)) order by r.created_at), '[]'::jsonb)
      from public.game_reports r where r.outcome is null),
    'restricted', (select coalesce(jsonb_agg(jsonb_build_object('id', x.profile_id, 'name', p.full_name, 'games', x.games, 'calls', x.calls) order by x.updated_at desc), '[]'::jsonb)
      from public.game_restrictions x join public.profiles p on p.id = x.profile_id where x.games or x.calls),
    'rooms', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'game', r.game, 'status', r.status, 'adults', r.adults, 'at', r.active_at,
        'call', (select count(*) from public.game_call_members m where m.room_id = r.id and m.seen_at > now() - interval '40 seconds'),
        'players', (select coalesce(jsonb_agg(jsonb_build_object('id', p.profile_id, 'name', f.full_name) order by p.seat), '[]'::jsonb)
          from public.game_players p join public.profiles f on f.id = p.profile_id where p.room_id = r.id and p.left_at is null)) order by r.active_at desc), '[]'::jsonb)
      from (select * from public.game_rooms where status <> 'closed' and active_at > now() - interval '24 hours' order by active_at desc limit 50) r),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('at', e.created_at, 'action', e.action, 'by', (select p.full_name from public.profiles p where p.id = e.actor_id),
        'about', (select p.full_name from public.profiles p where p.id = e.about_id)) order by e.id desc), '[]'::jsonb)
      from (select * from public.game_events order by id desc limit 20) e),
    'played', (select count(*) from public.game_matches));
end $$;

/* Stops or allows games or calls for one student. Stopping takes effect at once. */
create function game_admin_restrict(p_actor uuid, p_user uuid, p_what text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_room uuid;
begin
  perform public.game_admin_check(p_actor);
  if p_what not in ('games', 'calls') or not exists (select 1 from public.profiles p where p.id = p_user and p.role::text = 'student') then
    raise exception 'games:That can''t be done.';
  end if;
  insert into public.game_restrictions (profile_id, games, calls) values (p_user, p_what = 'games' and p_on, p_what = 'calls' and p_on)
    on conflict (profile_id) do update set updated_at = now(),
      games = case when p_what = 'games' then p_on else public.game_restrictions.games end,
      calls = case when p_what = 'calls' then p_on else public.game_restrictions.calls end;
  insert into public.game_events (actor_id, about_id, action) values (p_actor, p_user, p_what || case when p_on then '_stopped' else '_allowed' end);
  if p_on then
    for v_room in delete from public.game_call_members m where m.profile_id = p_user returning m.room_id loop perform public.game_ping(v_room); end loop;
  end if;
end $$;

create function game_admin_resolve(p_actor uuid, p_report uuid, p_outcome text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_about uuid;
begin
  perform public.game_admin_check(p_actor);
  update public.game_reports r set outcome = p_outcome, resolved_by = p_actor, resolved_at = now() where r.id = p_report and r.outcome is null returning r.reported_id into v_about;
  if v_about is null then raise exception 'games:This report has already been answered.'; end if;
  if p_outcome = 'no_action' then
    insert into public.game_events (actor_id, about_id, action) values (p_actor, v_about, 'report_closed');
  else
    perform public.game_admin_restrict(p_actor, v_about, case p_outcome when 'calls_stopped' then 'calls' else 'games' end, true);
  end if;
end $$;

create function game_admin_close(p_actor uuid, p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.game_admin_check(p_actor);
  update public.game_rooms r set status = 'closed', version = r.version + 1 where r.id = p_room and r.status <> 'closed';
  if not found then raise exception 'games:This room is already closed.'; end if;
  delete from public.game_call_members m where m.room_id = p_room;
  insert into public.game_events (actor_id, action) values (p_actor, 'room_closed');
  perform public.game_ping(p_room);
end $$;

create function game_admin_settings(p_actor uuid, p_games boolean, p_calls boolean, p_minors_calls boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_room uuid;
begin
  perform public.game_admin_check(p_actor);
  update public.game_settings s set games_on = p_games, calls_on = p_calls, minors_calls_on = p_minors_calls, updated_at = now() where s.only_row;
  for v_room in delete from public.game_call_members m where not p_games or not p_calls or (not p_minors_calls and public.game_is_minor(m.profile_id)) returning m.room_id
  loop perform public.game_ping(v_room); end loop;
  insert into public.game_events (actor_id, action) values (p_actor,
    format('settings: games %s, calls %s, calls for under-18s %s', case when p_games then 'on' else 'off' end, case when p_calls then 'on' else 'off' end, case when p_minors_calls then 'on' else 'off' end));
end $$;

-- ------------------------------------------------------------
-- 7. Who may call what
-- ------------------------------------------------------------

/* May the signed-in person listen for changes in this room? The only function here that a browser can reach. */
create function game_can_listen(p_topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.game_players p where 'game:' || p.room_id::text = p_topic and p.profile_id = (select auth.uid()) and p.left_at is null);
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as name, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'game\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.name);
    execute format('grant execute on function %s to service_role', f.name);
  end loop;
end $$;
grant execute on function game_can_listen(text) to authenticated;

-- Listening only. There is no policy for sending, so a browser can't put anything into a room's notices.
do $$ begin
  if to_regclass('realtime.messages') is not null then
    execute $p$ create policy "game players hear their own room" on realtime.messages for select to authenticated
      using (realtime.messages.extension = 'broadcast' and public.game_can_listen((select realtime.topic()))) $p$;
  end if;
end $$;

commit;
