-- Modern Talent Hub: Hubs & Communities, the third section beside School Subjects and Activities.
-- Run after 0041_automatic_coach_approval.sql and BEFORE the website release that uses it: the website already running
-- keeps working with it.
--
-- What it adds
--   * hub_categories   the kinds of hub and community, which administrators can add to
--   * hubs             one hub (structured learning), community (people with a shared interest) or, in the shop, one
--                      book or video for sale. An item for sale is a hub that people buy into: its private files open
--                      for buyers, and everything else (listing, approval, sharing, M-Pesa, wallet, reports) is shared.
--   * hub_sessions, hub_materials, hub_posts   what members see: meetings, files and links, the group discussion
--   * hub_members      who has joined, or asked to, and what they are waiting for
--   * hub_consents     a parent or guardian's yes for ONE hub, asked for every time someone under 18 joins
--   * hub_reports, hub_events   reports to administrators, and a record of who did what
--   * a private storage bucket, hub-files
--
-- What it changes in existing things. No row is changed, no payment function is replaced and no role is added.
--   * subscriptions gets one optional column, hub_id, so that a paid hub uses the enrolments, M-Pesa payments, split
--     (payment_split_teacher_pct), wallets and ledger that activities and lessons already use.
--   * live_sessions gets one optional column, hub_id, so that hubs can hold the same live classes.
--   * messaging_active_subscription also accepts a hub's members, so they and its organiser can use private messages
--     under the rules activities have. What it says about activities is unchanged.
--
-- Security model: browsers can't touch any hub table or file directly (no policies, no privileges). Everything goes
-- through the functions below, which only the server may call, with the person's id taken from their login. Each
-- function checks who that person is. Refusals meant for the person to read are raised as 'hubs:<message>'.
--
-- Who may do what
--   * organisers: approved coach/teacher accounts, for their own hubs; and administrators, for every hub.
--   * a hub is listed only after an administrator approves it. Changing its title, category, ages or
--     requirements later sends it back for approval.
--   * members: student accounts (adults and under-18s) who pass the age rule, with a guardian's yes if under 18.
--   * selling: organisers aged 18 and over. Buying from the shop: students aged 18 and over.
--   * driving instruction is for 18 and over, whatever an organiser or administrator types.
--
-- Undo with supabase/rollback/0042_hubs_and_communities_rollback.sql.

-- ------------------------------------------------------------
-- 1. Tables
-- ------------------------------------------------------------

create table hub_categories (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('hub', 'community', 'shop')),
  name text not null check (length(trim(name)) between 2 and 60),
  icon text not null default '⭐' check (length(icon) between 1 and 8),
  min_age int not null default 0 check (min_age between 0 and 99),
  -- Shown to everyone who wants to join anything in the category; they must confirm it.
  requirements text check (length(requirements) <= 1000),
  is_driving boolean not null default false,
  is_physical boolean not null default false, -- a thing the seller hands over or sends, not a file
  active boolean not null default true,
  sort int not null default 100,
  created_at timestamptz not null default now(),
  unique (id, kind),
  constraint hub_driving_is_for_adults check (not is_driving or min_age >= 18),
  constraint hub_physical_is_shop check (not is_physical or kind = 'shop')
);
create unique index hub_categories_name_key on hub_categories (kind, lower(name));

create table hubs (
  id uuid primary key default gen_random_uuid(),
  organiser_id uuid not null references profiles(id) on delete cascade,
  kind text not null,
  category_id uuid not null,
  title text not null check (length(trim(title)) between 3 and 120),
  summary text not null check (length(trim(summary)) between 10 and 200),
  description text check (length(description) <= 5000),
  outline text check (length(outline) <= 5000),
  audience text not null check (audience in ('children', 'teenagers', 'adults', 'all', 'custom')),
  min_age int not null default 0,
  max_age int,
  requirements text check (length(requirements) <= 1000),
  join_mode text not null default 'approval' check (join_mode in ('open', 'approval')),
  capacity int check (capacity between 1 and 5000), -- for something in the shop: how many copies there are,
  discussion text not null default 'members' check (discussion in ('off', 'organiser', 'members')),
  meeting_mode text not null default 'online' check (meeting_mode in ('online', 'in_person', 'both')),
  area text check (length(area) <= 120),
  schedule text check (length(schedule) <= 300),
  price numeric(10,2) not null default 0,
  billing billing_cycle not null default 'free',
  cover_path text,
  status text not null default 'draft' check (status in ('draft', 'pending', 'published', 'closed', 'suspended')),
  review_note text check (length(review_note) <= 1000),
  approved_at timestamptz,
  rights_confirmed_at timestamptz, -- the seller said the work is theirs to sell
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (category_id, kind) references hub_categories (id, kind),
  constraint hub_ages_match_audience check (case audience
    when 'children' then min_age = 4 and max_age is not distinct from 12
    when 'teenagers' then min_age = 13 and max_age is not distinct from 17
    when 'adults' then min_age = 18 and max_age is null
    when 'all' then min_age = 0 and max_age is null
    else min_age between 0 and 99 and (max_age is null or max_age between min_age and 110) end),
  -- Whole shillings, up to M-Pesa's limit for one payment: the same rule as lessons (0036).
  constraint hub_price_valid check (price between 0 and 250000 and price = trunc(price) and (billing::text = 'free') = (price = 0)),
  constraint hub_billing_offered check (billing::text in ('month', 'term', 'week', 'one-time', 'free')),
  constraint hub_shop_rules check (kind <> 'shop' or (billing::text in ('one-time', 'free') and join_mode = 'open' and discussion = 'off' and rights_confirmed_at is not null))
);
create index hubs_organiser_idx on hubs (organiser_id);
create index hubs_browse_idx on hubs (status, kind, category_id);
create trigger trg_hubs_updated_at before update on hubs for each row execute function set_updated_at();

create table hub_sessions (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null references hubs(id) on delete cascade,
  title text not null check (length(trim(title)) between 2 and 120),
  starts_at timestamptz not null,
  duration_minutes int not null check (duration_minutes between 10 and 1440),
  place text check (length(place) <= 300),
  meeting_url text check (meeting_url ~ '^https://' and length(meeting_url) <= 500),
  notes text check (length(notes) <= 1000),
  live_id uuid references live_sessions(id) on delete set null, -- held in the app's own live class
  created_at timestamptz not null default now()
);
create index hub_sessions_hub_idx on hub_sessions (hub_id, starts_at);

create table hub_materials (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null references hubs(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  storage_path text unique,
  file_type text,
  file_size bigint,
  url text check (url ~ '^https?://' and length(url) <= 500),
  created_at timestamptz not null default now(),
  constraint hub_material_file_or_link check ((storage_path is null) <> (url is null))
);
create index hub_materials_hub_idx on hub_materials (hub_id);

create table hub_members (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null references hubs(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  status text not null check (status in
    ('awaiting_guardian', 'awaiting_organiser', 'awaiting_payment', 'active', 'left', 'guardian_declined', 'declined', 'removed')),
  joined_free boolean not null default false,
  confirmed_at timestamptz, -- they confirmed the hub's requirements
  organiser_ok boolean not null default false,
  delivery text check (length(delivery) <= 500), -- a buyer's name, phone and place, for the seller of a physical item only
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (hub_id, profile_id)
);
create index hub_members_profile_idx on hub_members (profile_id);
create trigger trg_hub_members_updated_at before update on hub_members for each row execute function set_updated_at();

-- One row per email to a parent or guardian. Only a one-way hash of the secret in the link is stored (as in 0010).
create table hub_consents (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references hub_members(id) on delete cascade,
  guardian_email text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  decision text check (decision in ('approved', 'declined')),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index hub_consents_member_idx on hub_consents (member_id);

create table hub_posts (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null references hubs(id) on delete cascade,
  author_id uuid not null references profiles(id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 2000),
  hidden text check (hidden in ('reported', 'removed')), -- null: shown
  created_at timestamptz not null default now()
);
create index hub_posts_hub_idx on hub_posts (hub_id, created_at desc);
create index hub_posts_author_idx on hub_posts (author_id);

create table hub_reports (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null references hubs(id) on delete cascade,
  post_id uuid references hub_posts(id) on delete cascade,
  reporter_id uuid not null references profiles(id) on delete cascade,
  reason text not null check (reason in ('safety', 'bullying', 'inappropriate', 'spam', 'money', 'not_received', 'copyright', 'other')),
  details text check (length(details) <= 1000),
  outcome text check (outcome in ('no_action', 'post_removed', 'hub_suspended')), -- null: open
  resolved_by uuid references profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index hub_reports_once on hub_reports (hub_id, reporter_id, coalesce(post_id, hub_id)) where outcome is null;

create table hub_events (
  id bigint generated always as identity primary key,
  hub_id uuid not null references hubs(id) on delete cascade,
  actor_id uuid references profiles(id) on delete set null, -- null: a parent or guardian, or the app itself
  action text not null,
  detail text,
  created_at timestamptz not null default now()
);
create index hub_events_hub_idx on hub_events (hub_id, id desc);

do $$
declare t text;
begin
  foreach t in array array['hub_categories','hubs','hub_sessions','hub_materials','hub_members','hub_consents','hub_posts','hub_reports','hub_events'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on table %I from public, anon, authenticated', t);
  end loop;
end $$;

-- Private: no storage policy mentions it, so files are reachable only through links the server signs.
insert into storage.buckets (id, name, public) values ('hub-files', 'hub-files', false) on conflict (id) do nothing;

-- ------------------------------------------------------------
-- 2. Paid hubs use the existing enrolments and payments
-- ------------------------------------------------------------

alter table subscriptions
  add column hub_id uuid references hubs(id) on delete cascade,
  drop constraint subscriptions_one_parent,
  add constraint subscriptions_one_parent check (num_nonnulls(activity_id, lesson_id, hub_id) = 1),
  add constraint subscriptions_student_id_hub_id_key unique (student_id, hub_id);

-- The rule of guard_paid_enrolments (0031, 0036) for hub enrolments, in a trigger of its own so that function stays
-- as it is: active only while its own verified payment is being completed. It also sets how long the payment lasts,
-- which handle_transaction_completed (0036) leaves empty for anything that isn't an activity or a lesson.
create function guard_hub_enrolments()
returns trigger language plpgsql security definer
set search_path = '' as $$
declare
  v_hub public.hubs;
begin
  if tg_op = 'UPDATE' and new.hub_id is distinct from old.hub_id then
    raise exception 'An enrolment cannot be moved to another hub.';
  end if;
  if new.hub_id is null then return new; end if;

  select * into v_hub from public.hubs h where h.id = new.hub_id;
  if tg_op = 'INSERT' and (new.teacher_id is distinct from v_hub.organiser_id or v_hub.price <= 0) then
    raise exception 'This enrolment does not match the hub.';
  end if;
  -- Browsers may add a waiting enrolment of their own, so check that this person has joined and may pay.
  if tg_op = 'INSERT' and not exists (select 1 from public.hub_members m
      where m.hub_id = new.hub_id and m.profile_id = new.student_id and m.status in ('awaiting_payment', 'active')) then
    raise exception 'This person has not joined the hub.';
  end if;
  if new.status is distinct from 'active' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'active'
     and (old.current_period_end is null or new.current_period_end <= old.current_period_end) then
    return new;
  end if;

  if not exists (
    select 1 from public.payment_transactions p
    where p.subscription_id = new.id and p.student_id = new.student_id and p.status in ('pending', 'expired', 'review')
      and p.expected_amount = (
        select sum(l.amount) from public.wallet_ledger l
        where l.payment_transaction_id = p.id and l.entry_type = 'payment_credit')
  ) then
    raise exception 'This hub must be paid for before joining.';
  end if;

  new.current_period_end := case v_hub.billing::text
    when 'month' then pg_catalog.now() + interval '30 days'
    when 'term' then pg_catalog.now() + interval '90 days'
    when 'week' then pg_catalog.now() + interval '7 days'
    else null end;
  return new;
end;
$$;
create trigger trg_hub_guard_enrolments before insert or update on subscriptions
  for each row execute function guard_hub_enrolments();

-- A confirmed payment makes the person a member, unless they were removed meanwhile. Someone who left while the payment
-- was going through comes back the usual way, so an under-18 needs their guardian's yes again.
create function activate_paid_hub_member()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform hub_advance(m.id) from hub_members m
   where m.hub_id = new.hub_id and m.profile_id = new.student_id and m.status in ('awaiting_payment', 'left');
  return null;
end;
$$;
create trigger trg_hub_member_paid after update on subscriptions
  for each row when (new.hub_id is not null and new.status = 'active'
    and (old.status is distinct from 'active' or new.current_period_end is distinct from old.current_period_end)) execute function activate_paid_hub_member();

-- ------------------------------------------------------------
-- 2b. Live classes, as activities have them
-- ------------------------------------------------------------

-- A hub can hold many live classes, so there is no unique index as for a lesson or an activity. No read policy
-- mentions hubs: the organiser reads their own rows as before, and members get theirs from the server.
alter table live_sessions
  add column hub_id uuid references hubs(id) on delete cascade,
  drop constraint live_sessions_kind_check,
  add constraint live_sessions_kind_check check (kind in ('lesson', 'activity', 'hub')),
  drop constraint live_sessions_one_parent,
  add constraint live_sessions_one_parent check (
    num_nonnulls(lesson_id, activity_id, hub_id) = 1
    and case kind when 'lesson' then lesson_id is not null when 'activity' then activity_id is not null else hub_id is not null end
  );
create index live_sessions_hub_idx on live_sessions (hub_id) where hub_id is not null;

-- Uploaded videos can have the same choice of qualities (0037).
alter table video_streams
  drop constraint video_streams_bucket_check,
  add constraint video_streams_bucket_check check (bucket in ('lesson-materials', 'activity-materials', 'hub-files'));

-- ------------------------------------------------------------
-- 3. The rules, in one place
-- ------------------------------------------------------------

/* Whole years old today in Kenya, or null without an age record. */
create function hub_age(p_user uuid)
returns int language sql stable security definer set search_path = public, pg_temp as $$
  select date_part('year', age((now() at time zone 'Africa/Nairobi')::date, date_of_birth))::int
  from age_records where profile_id = p_user;
$$;

create function hub_is_admin(p_user uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from profiles where id = p_user and role = 'admin');
$$;

/* May this person organise hubs at all? */
create function hub_is_organiser(p_user uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select hub_is_admin(p_user) or (age_cleared(p_user) and exists (
    select 1 from profiles p join teacher_profiles t on t.profile_id = p.id
    where p.id = p_user and p.role = 'teacher' and t.approved));
$$;

create function hub_can_manage(p_user uuid, p_hub uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from hubs h where h.id = p_hub
    and (hub_is_admin(p_user) or (h.organiser_id = p_user and hub_is_organiser(p_user))));
$$;

/* Listed and open to new people: approved by an administrator, its organiser still may organise, its category is in use. */
create function hub_is_listed(h hubs)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select h.status = 'published' and hub_is_organiser(h.organiser_id)
    and exists (select 1 from hub_categories c where c.id = h.category_id and c.active);
$$;

/* The stricter of the hub's and its category's minimum age: raising a category's age takes effect at once. */
create function hub_min_age(h hubs)
returns int language sql stable security definer set search_path = public, pg_temp as $$
  select greatest(h.min_age, c.min_age) from hub_categories c where c.id = h.category_id;
$$;

create function hub_age_ok(p_user uuid, h hubs)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(hub_age(p_user) >= hub_min_age(h) and (h.max_age is null or hub_age(p_user) <= h.max_age), false);
$$;

/* A member who may open the private part: joined, account still approved, hub not suspended, and paid up if it has a price. */
create function hub_has_access(p_user uuid, p_hub uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select age_cleared(p_user) and exists (
    select 1 from hubs h join hub_members m on m.hub_id = h.id and m.profile_id = p_user
    where h.id = p_hub and m.status = 'active' and h.approved_at is not null and h.status <> 'suspended'
      and (h.price = 0 or m.joined_free or exists (
        select 1 from subscriptions s where s.hub_id = h.id and s.student_id = p_user and s.status = 'active'
          and (s.current_period_end is null or s.current_period_end > now()))));
$$;

/* Is this student in any hub this person organises, or have they bought from them? Used by private messages. */
create function hub_is_member_of(p_student uuid, p_organiser uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from hubs h where h.organiser_id = p_organiser and hub_has_access(p_student, h.id));
$$;

-- The first half is 0011's, word for word, with the search path 0031 gave it. The second: a member (or buyer) and the organiser may message each other,
-- with everything 0011 adds: both accounts approved, and a coach never writes first to someone under 18.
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
  ) or (p_activity is null and hub_is_member_of(p_student, p_teacher));
$$;

/* Places (or copies) taken. Someone who hasn't paid holds one for a day. */
create function hub_places_taken(p_hub uuid)
returns bigint language sql stable security definer set search_path = public, pg_temp as $$
  select count(*) from hub_members where hub_id = p_hub and (status in ('awaiting_guardian', 'awaiting_organiser', 'active')
    or (status = 'awaiting_payment' and updated_at > now() - interval '1 day'));
$$;

/* How a member is named to other members: under-18s by first name only, adults by first name and initial. */
create function hub_short_name(p_user uuid)
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select split_part(trim(p.full_name), ' ', 1)
    || case when coalesce(hub_age(p.id), 0) >= 18 and position(' ' in trim(p.full_name)) > 0
         then ' ' || upper(left(regexp_replace(trim(p.full_name), '^.*\s', ''), 1)) || '.' else '' end
  from profiles p where p.id = p_user;
$$;

create function hub_log(p_hub uuid, p_actor uuid, p_action text, p_detail text default null)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into hub_events (hub_id, actor_id, action, detail) values (p_hub, p_actor, p_action, left(p_detail, 1000));
$$;

create function hub_require_manager(p_actor uuid, p_hub uuid)
returns hubs language plpgsql security definer set search_path = public, pg_temp as $$
declare h hubs;
begin
  select * into h from hubs where id = p_hub for update;
  if not found or not hub_can_manage(p_actor, p_hub) then raise exception 'hubs:This page isn''t available.'; end if;
  return h;
end;
$$;

create function hub_require_admin(p_actor uuid)
returns void language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not hub_is_admin(p_actor) then raise exception 'hubs:Administrator access is required.'; end if;
end;
$$;

/* What a card or page shows about a hub before joining. No exact place, meeting link, file, or anyone but the organiser. */
create function hub_card(h hubs)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', h.id, 'kind', h.kind, 'title', h.title, 'summary', h.summary, 'status', h.status,
    'category', c.name, 'category_id', c.id, 'icon', c.icon, 'driving', c.is_driving, 'physical', c.is_physical,
    'audience', h.audience, 'min_age', greatest(h.min_age, c.min_age), 'max_age', h.max_age,
    'price', h.price, 'billing', h.billing, 'meeting_mode', h.meeting_mode, 'area', h.area, 'schedule', h.schedule,
    'join_mode', h.join_mode, 'cover_path', h.cover_path, 'capacity', h.capacity,
    'members', (select count(*) from hub_members m where m.hub_id = h.id and m.status = 'active'),
    'organiser', jsonb_build_object('id', p.id, 'by_mth', p.role = 'admin',
      'name', case when p.role = 'admin' then 'Modern Talent Hub' else p.full_name end,
      'avatar_url', case when p.role = 'admin' then null else p.avatar_url end,
      'specialty', (select t.specialty from teacher_profiles t where t.profile_id = p.id)))
  from hub_categories c, profiles p where c.id = h.category_id and p.id = h.organiser_id;
$$;

create function hub_details(h hubs)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select hub_card(h) || jsonb_build_object('description', h.description, 'outline', h.outline, 'discussion', h.discussion,
    'requirements', nullif(concat_ws(E'\n', c.requirements, h.requirements), ''))
  from hub_categories c where c.id = h.category_id;
$$;

create function hub_post_list(p_viewer uuid, p_hub uuid, p_manager boolean)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x.j order by x.created_at desc), '[]') from (
    select o.created_at, jsonb_build_object('id', o.id, 'body', o.body, 'at', o.created_at, 'hidden', o.hidden, 'mine', o.author_id = p_viewer,
      'by_organiser', o.author_id = h.organiser_id or p.role = 'admin',
      'author', case when p.role = 'admin' then 'Modern Talent Hub' when o.author_id = h.organiser_id or p_manager then p.full_name else hub_short_name(p.id) end) j
    from hub_posts o join hubs h on h.id = o.hub_id join profiles p on p.id = o.author_id
    where o.hub_id = p_hub and (o.hidden is null or p_manager)
    order by o.created_at desc limit 100) x;
$$;

create function hub_inside(p_viewer uuid, p_hub uuid, p_manager boolean)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'starts_at', s.starts_at,
        'duration_minutes', s.duration_minutes, 'place', s.place, 'meeting_url', s.meeting_url, 'notes', s.notes,
        'live', case when l.id is not null then jsonb_build_object('id', l.id, 'status', l.status, 'scheduled_at', l.scheduled_at,
          'duration_minutes', l.duration_minutes, 'started_at', l.started_at) end) order by s.starts_at), '[]')
      from hub_sessions s left join live_sessions l on l.id = s.live_id where s.hub_id = p_hub and (p_manager or s.starts_at > now() - interval '1 day')),
    'materials', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'title', m.title, 'storage_path', m.storage_path,
        'file_type', m.file_type, 'file_size', m.file_size, 'url', m.url) order by m.created_at), '[]')
      from hub_materials m where m.hub_id = p_hub),
    'posts', hub_post_list(p_viewer, p_hub, p_manager));
$$;

-- ------------------------------------------------------------
-- 4. Browsing and joining
-- ------------------------------------------------------------

create function hub_category_list(p_actor uuid)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'name', c.name, 'icon', c.icon, 'min_age', c.min_age,
    'requirements', c.requirements, 'driving', c.is_driving, 'physical', c.is_physical, 'active', c.active,
    'used', (select count(*) from hubs h where h.category_id = c.id)) order by c.kind desc, c.sort, c.name), '[]')
  from hub_categories c where c.active or hub_is_admin(p_actor);
$$;

/* Listed hubs this person's age allows. Nobody is shown offerings for another age group. */
create function hub_browse(p_user uuid, p_kind text default null, p_category uuid default null, p_search text default null)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(hub_card(h) order by h.approved_at desc, h.id), '[]')
  from hubs h join hub_categories c on c.id = h.category_id join profiles o on o.id = h.organiser_id
  where age_cleared(p_user) and hub_is_listed(h) and hub_age_ok(p_user, h)
    and (p_kind is null or h.kind = p_kind) and (p_category is null or h.category_id = p_category)
    and (nullif(trim(p_search), '') is null
      or position(lower(trim(p_search)) in lower(concat_ws(' ', h.title, h.summary, c.name, h.area, case when o.role = 'teacher' then o.full_name end))) > 0);
$$;

create function hub_mine(p_user uuid)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(hub_card(h) || jsonb_build_object('member_status', m.status, 'access', hub_has_access(p_user, h.id)) order by m.updated_at desc), '[]')
  from hub_members m join hubs h on h.id = m.hub_id
  where m.profile_id = p_user and h.status <> 'suspended'
    and m.status in ('awaiting_guardian', 'awaiting_organiser', 'awaiting_payment', 'active');
$$;

/* One hub, for a student. Null when there is nothing they may see. The private part only with access. */
create function hub_view(p_user uuid, p_hub uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  h hubs;
  m hub_members;
  v_access boolean := hub_has_access(p_user, p_hub);
  v_sub subscriptions;
begin
  select * into h from hubs where id = p_hub;
  if not found or not age_cleared(p_user) then return null; end if;
  select * into m from hub_members where hub_id = p_hub and profile_id = p_user;
  if not v_access and not hub_is_listed(h) and (m.id is null or h.approved_at is null or m.status not in ('active', 'awaiting_guardian', 'awaiting_organiser', 'awaiting_payment')) then
    return null;
  end if;
  if h.status = 'suspended' then return null; end if;
  if m.id is null and not hub_age_ok(p_user, h) then
    return jsonb_build_object('not_for_your_age', true, 'title', h.title, 'kind', h.kind, 'min_age', hub_min_age(h), 'max_age', h.max_age);
  end if;
  select * into v_sub from subscriptions where hub_id = p_hub and student_id = p_user;
  return hub_details(h) || jsonb_build_object(
    'access', v_access,
    'open', hub_is_listed(h),
    'member_status', m.status,
    'under_18', coalesce(hub_age(p_user), 0) < 18,
    'full', h.capacity is not null and hub_places_taken(h.id) >= h.capacity,
    'delivery', m.delivery,
    'expired', m.status = 'active' and not v_access and v_sub.current_period_end <= now(),
    'paid_until', case when v_access then v_sub.current_period_end end,
    'open_payment', (select jsonb_build_object('id', t.id, 'status', t.status) from payment_transactions t
      where t.subscription_id = v_sub.id and not v_access and t.status in ('pending', 'review') limit 1),
    'guardian_emailed', exists (select 1 from hub_consents k where k.member_id = m.id and k.decided_at is null and k.expires_at > now()))
    || case when v_access then hub_inside(p_user, p_hub, false) else '{}' end;
end;
$$;

/* Works out what a membership is waiting for next, in order: guardian, organiser, payment. */
create function hub_advance(p_member uuid)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  m hub_members;
  h hubs;
  v_next text;
begin
  select * into m from hub_members where id = p_member for update;
  select * into h from hubs where id = m.hub_id;
  v_next := case
    when coalesce(hub_age(m.profile_id), 0) < 18
      and not exists (select 1 from hub_consents where member_id = m.id and decision = 'approved') then 'awaiting_guardian'
    when h.join_mode = 'approval' and not m.organiser_ok then 'awaiting_organiser'
    when h.price > 0 and not exists (select 1 from subscriptions s where s.hub_id = h.id and s.student_id = m.profile_id and s.status = 'active'
      and (s.current_period_end is null or s.current_period_end > now())) then 'awaiting_payment'
    else 'active' end;
  update hub_members set status = v_next, joined_free = (h.price = 0 and v_next = 'active') where id = m.id;
  return v_next;
end;
$$;

create function hub_join(p_user uuid, p_hub uuid, p_confirmed boolean, p_delivery text default null)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  h hubs;
  m hub_members;
  v_status text;
  v_delivery text := nullif(trim(p_delivery), '');
begin
  if not exists (select 1 from profiles where id = p_user and role = 'student') then
    raise exception 'hubs:Only student accounts can join. Adults can have one too.';
  end if;
  if not age_cleared(p_user) then raise exception 'hubs:Please finish setting up your account first.'; end if;
  select * into h from hubs where id = p_hub for update; -- one at a time, so the last place can't be given twice
  if not found or not hub_is_listed(h) then raise exception 'hubs:This isn''t open to new people right now.'; end if;
  if not hub_age_ok(p_user, h) then raise exception 'hubs:This isn''t open to your age group.'; end if;
  if h.kind = 'shop' and coalesce(hub_age(p_user), 0) < 18 then raise exception 'hubs:Only adults can buy. Please ask your parent or guardian to buy it with their own account.'; end if;

  select * into m from hub_members where hub_id = p_hub and profile_id = p_user;
  if m.status in ('awaiting_guardian', 'awaiting_organiser', 'awaiting_payment', 'active') then return m.status; end if;
  if m.status in ('removed', 'declined') then raise exception 'hubs:The organiser has not accepted you here. Contact Modern Talent Hub if you think this is a mistake.'; end if;
  if m.status = 'guardian_declined' then raise exception 'hubs:Your parent or guardian said no to this one. If they change their mind, they can write to Modern Talent Hub.'; end if;

  if not coalesce(p_confirmed, false) and hub_details(h) ->> 'requirements' is not null then
    raise exception 'hubs:Please read the requirements and confirm that you meet them.';
  end if;
  if (select is_physical from hub_categories where id = h.category_id) then
    if coalesce(length(v_delivery), 0) not between 10 and 500 then raise exception 'hubs:Please write your name, phone number and where you want to get it.'; end if;
  else v_delivery := null; end if;
  if h.capacity is not null and h.capacity <= hub_places_taken(p_hub) then
    raise exception 'hubs:%', case when h.kind = 'shop' then 'Sorry, this is sold out.' else 'Sorry, this is full.' end;
  end if;

  insert into hub_members (hub_id, profile_id, status, confirmed_at, delivery) values (p_hub, p_user, 'awaiting_organiser', now(), v_delivery)
  on conflict (hub_id, profile_id) do update set status = 'awaiting_organiser', confirmed_at = now(), organiser_ok = false, delivery = v_delivery
  returning * into m;
  v_status := hub_advance(m.id);
  perform hub_log(p_hub, p_user, 'joined', v_status);
  return v_status;
end;
$$;

create function hub_leave(p_user uuid, p_hub uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if hub_has_access(p_user, p_hub) and exists (select 1 from hubs where id = p_hub and kind = 'shop') then
    raise exception 'hubs:You already have this, so there is nothing to cancel.';
  end if;
  update hub_members set status = 'left', delivery = null where hub_id = p_hub and profile_id = p_user
    and status in ('awaiting_guardian', 'awaiting_organiser', 'awaiting_payment', 'active');
  if found then
    -- An emailed link must not bring them back, and coming back needs a new yes.
    delete from hub_consents where member_id = (select id from hub_members where hub_id = p_hub and profile_id = p_user);
    perform hub_log(p_hub, p_user, 'left');
  end if;
end;
$$;

/* What someone is about to pay for, or an explanation. Read by the payment route, which does everything else as before. */
create function hub_payment_item(p_user uuid, p_hub uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  h hubs;
  m hub_members;
begin
  select * into h from hubs where id = p_hub;
  select * into m from hub_members where hub_id = p_hub and profile_id = p_user;
  if h.id is null or m.id is null or not age_cleared(p_user) or h.approved_at is null or h.status = 'suspended'
     or not hub_is_organiser(h.organiser_id) or m.status not in ('awaiting_payment', 'active') or hub_has_access(p_user, p_hub) then
    raise exception 'hubs:You can''t pay for this yet. Join first, and wait for any approval it needs.';
  end if;
  if m.status = 'awaiting_payment' and h.capacity <= (select count(*) from hub_members where hub_id = p_hub and status = 'active') then
    raise exception 'hubs:%', case when h.kind = 'shop' then 'Sorry, this is sold out.' else 'Sorry, this is full.' end;
  end if;
  return jsonb_build_object('id', h.id, 'teacher_id', h.organiser_id, 'title', h.title, 'price', h.price, 'status', 'published');
end;
$$;

-- ------------------------------------------------------------
-- 5. A parent or guardian's yes, for one hub
-- ------------------------------------------------------------

/* Records a request and returns the address to email. The person can't choose the address: it is the one on their account. */
create function hub_consent_start(p_user uuid, p_hub uuid, p_token_hash text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  m hub_members;
  v_email text;
begin
  select * into m from hub_members where hub_id = p_hub and profile_id = p_user for update;
  if m.status is distinct from 'awaiting_guardian' then raise exception 'hubs:No permission is needed right now.'; end if;
  select guardian_email into v_email from age_records where profile_id = p_user;
  if v_email is null then raise exception 'hubs:We have no parent or guardian email for you. Please contact Modern Talent Hub.'; end if;
  if (select count(*) from hub_consents k join hub_members x on x.id = k.member_id where x.profile_id = p_user and k.created_at > now() - interval '1 day') >= 5 then
    raise exception 'hubs:We have already sent several emails today. Please try again tomorrow.';
  end if;
  update hub_consents set expires_at = now() where member_id = m.id and decided_at is null and expires_at > now();
  insert into hub_consents (member_id, guardian_email, token_hash, expires_at) values (m.id, v_email, p_token_hash, now() + interval '7 days');
  return v_email;
end;
$$;

/* The email didn't go out: the request must not look as if it did. */
create function hub_consent_cancel(p_token_hash text)
returns void language sql security definer set search_path = public, pg_temp as $$
  delete from hub_consents where token_hash = p_token_hash and decided_at is null;
$$;

create function hub_consent_view(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  k hub_consents;
  m hub_members;
  h hubs;
begin
  select * into k from hub_consents where token_hash = p_token_hash;
  if not found then return jsonb_build_object('state', 'invalid'); end if;
  if k.decided_at is not null then return jsonb_build_object('state', 'used'); end if;
  if k.expires_at <= now() then return jsonb_build_object('state', 'expired'); end if;
  select * into m from hub_members where id = k.member_id;
  select * into h from hubs where id = m.hub_id;
  if m.status <> 'awaiting_guardian' or h.status = 'suspended' then return jsonb_build_object('state', 'invalid'); end if;
  return jsonb_build_object('state', 'open', 'child', (select full_name from profiles where id = m.profile_id), 'hub', hub_details(h));
end;
$$;

create function hub_consent_decide(p_token_hash text, p_decision text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  k hub_consents;
  m hub_members;
  v_state text;
begin
  if p_decision is null or p_decision not in ('approved', 'declined') then return 'invalid'; end if;
  select * into k from hub_consents where token_hash = p_token_hash for update;
  v_state := hub_consent_view(p_token_hash) ->> 'state';
  if v_state <> 'open' then return v_state; end if;
  update hub_consents set decision = p_decision, decided_at = now() where id = k.id;
  select * into m from hub_members where id = k.member_id;
  if p_decision = 'approved' then perform hub_advance(m.id);
  else update hub_members set status = 'guardian_declined' where id = m.id; end if;
  perform hub_log(m.hub_id, null, 'guardian_' || p_decision);
  return p_decision;
end;
$$;

-- ------------------------------------------------------------
-- 6. Organising
-- ------------------------------------------------------------

/* Creates a draft (p_hub null) or saves changes. Only the fields named here are ever written. */
create function hub_save(p_actor uuid, p_hub uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old hubs;
  h hubs;
  c hub_categories;
  v_back boolean := false;
begin
  if p_hub is null then
    if not hub_is_organiser(p_actor) then raise exception 'hubs:Your account must be approved before you can create this.'; end if;
    h.id := gen_random_uuid(); h.organiser_id := p_actor; h.status := 'draft'; h.created_at := now(); h.updated_at := now();
  else
    h := hub_require_manager(p_actor, p_hub);
    if h.status = 'suspended' and not hub_is_admin(p_actor) then raise exception 'hubs:An administrator has suspended this, so it can''t be changed.'; end if;
  end if;
  v_old := h;

  select * into c from hub_categories where id = (p ->> 'category_id')::uuid;
  if not found or (not c.active and c.id is distinct from v_old.category_id) then raise exception 'hubs:Choose a category from the list.'; end if;
  if p_hub is not null and c.kind <> v_old.kind then raise exception 'hubs:This can''t be turned into another kind of listing. Please create a new one.'; end if;

  h.kind := c.kind; h.category_id := c.id;
  h.title := trim(p ->> 'title'); h.summary := trim(p ->> 'summary');
  h.description := nullif(trim(p ->> 'description'), ''); h.outline := nullif(trim(p ->> 'outline'), '');
  h.audience := p ->> 'audience';
  h.min_age := case h.audience when 'children' then 4 when 'teenagers' then 13 when 'adults' then 18 when 'all' then 0 else (p ->> 'min_age')::int end;
  h.max_age := case h.audience when 'children' then 12 when 'teenagers' then 17 when 'custom' then (p ->> 'max_age')::int end;
  h.requirements := nullif(trim(p ->> 'requirements'), '');
  h.join_mode := p ->> 'join_mode'; h.capacity := (p ->> 'capacity')::int; h.discussion := p ->> 'discussion';
  h.meeting_mode := p ->> 'meeting_mode'; h.area := nullif(trim(p ->> 'area'), ''); h.schedule := nullif(trim(p ->> 'schedule'), '');
  h.price := (p ->> 'price')::numeric; h.billing := (p ->> 'billing')::billing_cycle;

  if h.min_age is null then raise exception 'hubs:Enter the youngest age.'; end if;
  if h.min_age < c.min_age then
    raise exception 'hubs:%', c.name || ' is only for people aged ' || c.min_age || ' and over. Please choose adults, or an age range that starts at ' || c.min_age || ' or more.';
  end if;
  if h.kind = 'shop' then
    if p_hub is null then
      if p ->> 'rights' is distinct from 'yes' then raise exception 'hubs:Please confirm that you made this, or that you are allowed to sell it.'; end if;
      h.rights_confirmed_at := now();
    end if;
    if h.billing::text not in ('one-time', 'free') then raise exception 'hubs:Books and videos are sold with a one-time price.'; end if;
    h.join_mode := 'open'; h.discussion := 'off'; h.meeting_mode := 'online'; h.area := null; h.schedule := null;
    if c.is_physical and h.outline is null then raise exception 'hubs:Please write how the buyer gets it: collection or delivery.'; end if;
  end if;
  if (h.price > 0 or h.kind = 'shop') and not hub_is_admin(h.organiser_id) and coalesce(hub_age(h.organiser_id), 0) < 18 then
    raise exception 'hubs:Only adults can sell. Your account needs a date of birth that shows you are 18 or over.';
  end if;
  if h.price > 0 and not exists (select 1 from teacher_profiles where profile_id = h.organiser_id) then
    raise exception 'hubs:Only a coach or teacher account can charge, because payments go to the organiser''s wallet. Please make this one free.';
  end if;

  if p_hub is null then
    insert into hubs values (h.*);
    perform hub_log(h.id, p_actor, 'created');
  else
    v_back := h.status in ('published', 'closed') and not hub_is_admin(p_actor)
      and (h.title, h.category_id, h.min_age, coalesce(h.max_age, -1), coalesce(h.requirements, ''))
        is distinct from (v_old.title, v_old.category_id, v_old.min_age, coalesce(v_old.max_age, -1), coalesce(v_old.requirements, ''));
    if v_back then h.status := 'pending'; end if;
    update hubs set category_id = h.category_id, title = h.title, summary = h.summary, description = h.description, outline = h.outline,
      audience = h.audience, min_age = h.min_age, max_age = h.max_age, requirements = h.requirements, join_mode = h.join_mode,
      capacity = h.capacity, discussion = h.discussion, meeting_mode = h.meeting_mode, area = h.area, schedule = h.schedule,
      price = h.price, billing = h.billing, status = h.status where id = h.id;
    -- It became free: nobody has to pay any more.
    if h.price = 0 then update hub_members set status = 'active', joined_free = true where hub_id = h.id and status = 'awaiting_payment'; end if;
    perform hub_log(h.id, p_actor, 'edited', case when v_back then 'sent back for approval' end);
  end if;
  return jsonb_build_object('id', h.id, 'back_for_approval', v_back);
end;
$$;

/* submit: ask for approval (an administrator's own is published at once); close: no new people; reopen; delete: an unused draft. */
create function hub_organiser_action(p_actor uuid, p_hub uuid, p_action text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare h hubs := hub_require_manager(p_actor, p_hub);
begin
  if p_action = 'submit' and h.status = 'draft' then
    if length(coalesce(h.description, '')) < 30 then raise exception 'hubs:Please write a fuller description (at least 30 characters) first.'; end if;
    if h.kind = 'shop' and not exists (select 1 from hub_categories where id = h.category_id and is_physical)
       and not exists (select 1 from hub_materials where hub_id = p_hub and storage_path is not null) then
      raise exception 'hubs:Please upload the book or video first. Only people who pay can open it.';
    end if;
    if hub_is_admin(p_actor) then
      update hubs set status = 'published', approved_at = now(), review_note = null where id = p_hub;
    else
      update hubs set status = 'pending', review_note = null where id = p_hub;
    end if;
  elsif p_action = 'close' and h.status = 'published' then
    update hubs set status = 'closed' where id = p_hub;
  elsif p_action = 'reopen' and h.status = 'closed' then
    update hubs set status = 'published' where id = p_hub;
  elsif p_action = 'delete' and h.status = 'draft' then
    if exists (select 1 from hub_members where hub_id = p_hub) or exists (select 1 from subscriptions where hub_id = p_hub) then
      raise exception 'hubs:People have already joined this, so it can''t be deleted.';
    end if;
    delete from hubs where id = p_hub;
    return 'deleted';
  else
    raise exception 'hubs:That can''t be done right now. Please refresh the page.';
  end if;
  perform hub_log(p_hub, p_actor, p_action);
  return (select status from hubs where id = p_hub);
end;
$$;

create function hub_manage_list(p_actor uuid)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(hub_card(h) || jsonb_build_object(
    'waiting', (select count(*) from hub_members m where m.hub_id = h.id and m.status = 'awaiting_organiser')) order by h.created_at desc), '[]')
  from hubs h where h.organiser_id = p_actor and hub_is_organiser(p_actor);
$$;

/* Everything the organiser (or an administrator) sees of one hub. People: a name, adult or under 18, and where they
   are in joining. Never an email, phone number, date of birth, school or guardian. Someone whose parent or guardian
   hasn't agreed yet is only counted, not named. */
create function hub_manage_view(p_actor uuid, p_hub uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare h hubs;
begin
  if not hub_can_manage(p_actor, p_hub) then return null; end if;
  select * into h from hubs where id = p_hub;
  return hub_details(h) || jsonb_build_object(
    'own_requirements', h.requirements, 'own_min_age', h.min_age, 'review_note', h.review_note, 'approved', h.approved_at is not null,
    'is_admin', hub_is_admin(p_actor),
    'awaiting_guardian', (select count(*) from hub_members where hub_id = p_hub and status = 'awaiting_guardian'),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', p.full_name, 'status', m.status, 'at', m.updated_at,
        'under_18', coalesce(hub_age(p.id), 0) < 18, 'paid_up', hub_has_access(p.id, p_hub),
        -- Only an adult can be written to first, and only once they are in; where to send an item, only once it is paid for.
        'message_id', case when hub_age(p.id) >= 18 and h.organiser_id = p_actor and hub_has_access(p.id, p_hub) then p.id end,
        'delivery', case when hub_has_access(p.id, p_hub) then m.delivery end) order by p.full_name), '[]')
      from hub_members m join profiles p on p.id = m.profile_id
      where m.hub_id = p_hub and m.status in ('awaiting_organiser', 'awaiting_payment', 'active', 'declined', 'removed')),
    'events', case when hub_is_admin(p_actor) then (select coalesce(jsonb_agg(e.j), '[]') from (
      select jsonb_build_object('at', v.created_at, 'action', v.action, 'detail', v.detail, 'who', coalesce(p.full_name, 'Parent or guardian')) j
      from hub_events v left join profiles p on p.id = v.actor_id where v.hub_id = p_hub order by v.id desc limit 50) e) end)
    || hub_inside(p_actor, p_hub, true);
end;
$$;

create function hub_decide_member(p_actor uuid, p_member uuid, p_action text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  m hub_members;
  v_status text;
begin
  select * into m from hub_members where id = p_member;
  perform hub_require_manager(p_actor, m.hub_id);
  select * into m from hub_members where id = p_member for update;
  if p_action = 'accept' and m.status = 'awaiting_organiser' then
    update hub_members set organiser_ok = true where id = m.id;
    v_status := hub_advance(m.id);
  elsif p_action = 'decline' and m.status = 'awaiting_organiser' then v_status := 'declined';
  elsif p_action = 'remove' and m.status = 'active' and exists (select 1 from hubs where id = m.hub_id and kind = 'shop') then
    raise exception 'hubs:They have bought this, so it can''t be taken away.';
  elsif p_action = 'remove' and m.status in ('active', 'awaiting_payment') then v_status := 'removed';
  elsif p_action = 'allow_again' and (m.status in ('declined', 'removed') or (m.status = 'guardian_declined' and hub_is_admin(p_actor))) then v_status := 'left';
  else raise exception 'hubs:That has already changed. Please refresh the page.';
  end if;
  update hub_members set status = v_status where id = m.id;
  -- Coming back always needs the guardian's yes again.
  if v_status in ('left', 'removed', 'declined') then delete from hub_consents where member_id = m.id; end if;
  perform hub_log(m.hub_id, p_actor, 'member_' || p_action, hub_short_name(m.profile_id));
  return v_status;
end;
$$;

create function hub_save_session(p_actor uuid, p_hub uuid, p_session uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid := coalesce(p_session, gen_random_uuid());
  h hubs := hub_require_manager(p_actor, p_hub);
  l live_sessions;
  v_at timestamptz := (p ->> 'starts_at')::timestamptz;
  v_minutes int := (p ->> 'duration_minutes')::int;
begin
  if h.kind = 'shop' then raise exception 'hubs:Books and videos have no sessions.'; end if;
  if p_session is null then
    if (select count(*) from hub_sessions where hub_id = p_hub) >= 200 then raise exception 'hubs:That is the most sessions one hub can have. Please delete old ones first.'; end if;
    insert into hub_sessions (id, hub_id, title, starts_at, duration_minutes, place, meeting_url, notes)
    values (v_id, p_hub, trim(p ->> 'title'), (p ->> 'starts_at')::timestamptz, (p ->> 'duration_minutes')::int,
      nullif(trim(p ->> 'place'), ''), nullif(trim(p ->> 'meeting_url'), ''), nullif(trim(p ->> 'notes'), ''));
  else
    update hub_sessions set title = trim(p ->> 'title'), starts_at = (p ->> 'starts_at')::timestamptz, duration_minutes = (p ->> 'duration_minutes')::int,
      place = nullif(trim(p ->> 'place'), ''), meeting_url = nullif(trim(p ->> 'meeting_url'), ''), notes = nullif(trim(p ->> 'notes'), '')
    where id = p_session and hub_id = p_hub;
    if not found then raise exception 'hubs:That session no longer exists.'; end if;
  end if;

  -- The live class that goes with it: made, moved or taken away together, but never touched once it has started.
  select x.* into l from live_sessions x join hub_sessions s on s.live_id = x.id where s.id = v_id;
  if coalesce((p ->> 'live')::boolean, false) then
    if not exists (select 1 from teacher_profiles where profile_id = h.organiser_id) then raise exception 'hubs:Only a coach can hold a live class. Please use an online meeting link.'; end if;
    if v_minutes > 240 then raise exception 'hubs:A live class can last up to 240 minutes.'; end if;
    if l.id is null then
      insert into live_sessions (kind, hub_id, teacher_id, scheduled_at, duration_minutes) values ('hub', p_hub, h.organiser_id, v_at, v_minutes) returning * into l;
      update hub_sessions set live_id = l.id where id = v_id;
    elsif l.status = 'scheduled' then
      update live_sessions set scheduled_at = v_at, duration_minutes = v_minutes where id = l.id;
    end if;
  elsif l.status = 'scheduled' then
    delete from live_sessions where id = l.id;
  end if;
  return v_id;
end;
$$;

create function hub_delete_session(p_actor uuid, p_hub uuid, p_session uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform hub_require_manager(p_actor, p_hub);
  if exists (select 1 from hub_sessions s join live_sessions l on l.id = s.live_id where s.id = p_session and l.status = 'live') then
    raise exception 'hubs:End the live class first.';
  end if;
  delete from live_sessions where id = (select live_id from hub_sessions where id = p_session and hub_id = p_hub);
  delete from hub_sessions where id = p_session and hub_id = p_hub;
end;
$$;

/* A file already uploaded to "<hub id>/…", or a web link. */
create function hub_add_material(p_actor uuid, p_hub uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
  h hubs := hub_require_manager(p_actor, p_hub);
begin
  -- Anyone could pass a web address on, so what is sold has to be a private file.
  if h.kind = 'shop' and p ->> 'storage_path' is null then raise exception 'hubs:Please upload the file itself, so that only people who pay can open it.'; end if;
  if p ->> 'storage_path' is not null and split_part(p ->> 'storage_path', '/', 1) <> p_hub::text then raise exception 'hubs:That file doesn''t belong here.'; end if;
  if (select count(*) from hub_materials where hub_id = p_hub) >= 100 then raise exception 'hubs:That is the most files and links one hub can have.'; end if;
  insert into hub_materials (hub_id, title, storage_path, file_type, file_size, url)
  values (p_hub, trim(p ->> 'title'), p ->> 'storage_path', p ->> 'file_type', (p ->> 'file_size')::bigint, p ->> 'url') returning id into v_id;
  return v_id;
end;
$$;

/* Returns the file to delete from storage, if there is one. */
create function hub_delete_material(p_actor uuid, p_hub uuid, p_material uuid)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_path text;
  h hubs := hub_require_manager(p_actor, p_hub);
begin
  if h.kind = 'shop' and h.status <> 'draft' and (select count(*) from hub_materials where hub_id = p_hub) = 1 then
    raise exception 'hubs:People buy this file, so it can''t be the last one you delete. Add the new one first.';
  end if;
  delete from hub_materials where id = p_material and hub_id = p_hub returning storage_path into v_path;
  return v_path;
end;
$$;

/* Returns the earlier picture, to delete from storage. */
create function hub_set_cover(p_actor uuid, p_hub uuid, p_path text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare h hubs := hub_require_manager(p_actor, p_hub);
begin
  if p_path is not null and split_part(p_path, '/', 1) <> p_hub::text then raise exception 'hubs:That file doesn''t belong here.'; end if;
  update hubs set cover_path = p_path where id = p_hub;
  perform hub_log(p_hub, p_actor, 'picture_changed');
  return h.cover_path;
end;
$$;

-- ------------------------------------------------------------
-- 7. The group discussion, reports and moderation
-- ------------------------------------------------------------

create function hub_write_post(p_user uuid, p_hub uuid, p_body text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  h hubs;
  v_id uuid;
begin
  select * into h from hubs where id = p_hub;
  if not found or h.status = 'suspended' or not (hub_can_manage(p_user, p_hub) or (h.discussion = 'members' and hub_has_access(p_user, p_hub))) or h.discussion = 'off' then
    raise exception 'hubs:You can''t write here.';
  end if;
  if (select count(*) from hub_posts where author_id = p_user and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'hubs:You have written a lot in the last hour. Please take a short break.';
  end if;
  insert into hub_posts (hub_id, author_id, body) values (p_hub, p_user, trim(p_body)) returning id into v_id;
  return v_id;
end;
$$;

/* The author deletes their own; the organiser or an administrator hides anyone's. A reported post is kept, hidden, as evidence. */
create function hub_remove_post(p_user uuid, p_post uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare o hub_posts;
begin
  select * into o from hub_posts where id = p_post;
  if not found or not (o.author_id = p_user or hub_can_manage(p_user, o.hub_id)) then raise exception 'hubs:That message isn''t available.'; end if;
  if o.author_id = p_user and not exists (select 1 from hub_reports where post_id = p_post) then
    delete from hub_posts where id = p_post;
  else
    update hub_posts set hidden = 'removed' where id = p_post;
  end if;
  perform hub_log(o.hub_id, p_user, 'message_removed');
end;
$$;

/* To administrators. The organiser never learns who reported. A message reported in a group that under-18s can join is
   hidden at once, until an administrator has looked. */
create function hub_report(p_user uuid, p_hub uuid, p_post uuid, p_reason text, p_details text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare h hubs;
begin
  select * into h from hubs where id = p_hub;
  if not found or not (hub_can_manage(p_user, p_hub)
      or (p_post is null and age_cleared(p_user) and (hub_is_listed(h) or hub_has_access(p_user, p_hub)))
      or (p_post is not null and hub_has_access(p_user, p_hub) and exists (select 1 from hub_posts where id = p_post and hub_id = p_hub and hidden is null))) then
    raise exception 'hubs:That isn''t available.';
  end if;
  if p_post is not null and not exists (select 1 from hub_posts where id = p_post and hub_id = p_hub) then raise exception 'hubs:That isn''t available.'; end if;
  insert into hub_reports (hub_id, post_id, reporter_id, reason, details) values (p_hub, p_post, p_user, p_reason, nullif(trim(p_details), ''))
  on conflict do nothing;
  if p_post is not null and h.min_age < 18 then update hub_posts set hidden = 'reported' where id = p_post and hidden is null; end if;
end;
$$;

create function hub_admin_overview(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform hub_require_admin(p_actor);
  return jsonb_build_object(
    'hubs', (select coalesce(jsonb_agg(hub_card(h) || jsonb_build_object('review_note', h.review_note, 'description', h.description,
        'requirements', h.requirements, 'was_approved', h.approved_at is not null, 'waiting_since', h.updated_at) order by h.updated_at desc), '[]') from hubs h),
    'reports', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'hub_id', r.hub_id, 'hub', h.title, 'reason', r.reason, 'details', r.details,
        'at', r.created_at, 'reporter', p.full_name, 'post', o.body, 'post_author', a.full_name) order by r.created_at), '[]')
      from hub_reports r join hubs h on h.id = r.hub_id join profiles p on p.id = r.reporter_id
      left join hub_posts o on o.id = r.post_id left join profiles a on a.id = o.author_id where r.outcome is null));
end;
$$;

/* approve | changes (back to the organiser, with a note) | suspend (members lose access too) | restore */
create function hub_review(p_actor uuid, p_hub uuid, p_decision text, p_note text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  h hubs;
  v_note text := nullif(trim(p_note), '');
  v_status text;
begin
  perform hub_require_admin(p_actor);
  h := hub_require_manager(p_actor, p_hub);
  if p_decision in ('changes', 'suspend') and v_note is null then raise exception 'hubs:Please write a short note, so the organiser knows why.'; end if;
  v_status := case
    when p_decision = 'approve' and h.status = 'pending' then 'published'
    when p_decision = 'changes' and h.status = 'pending' then 'draft'
    when p_decision = 'suspend' and h.status <> 'suspended' then 'suspended'
    when p_decision = 'restore' and h.status = 'suspended' then case when h.approved_at is null then 'draft' else 'published' end end;
  if v_status is null then raise exception 'hubs:That has already changed. Please refresh the page.'; end if;
  update hubs set status = v_status, review_note = v_note, approved_at = case when p_decision = 'approve' then now() else approved_at end where id = p_hub;
  perform hub_log(p_hub, p_actor, 'admin_' || p_decision, v_note);
  return v_status;
end;
$$;

create function hub_resolve_report(p_actor uuid, p_report uuid, p_outcome text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r hub_reports;
begin
  perform hub_require_admin(p_actor);
  select * into r from hub_reports where id = p_report for update;
  if not found or r.outcome is not null then raise exception 'hubs:That report has already been dealt with.'; end if;
  if p_outcome = 'post_removed' and r.post_id is null then raise exception 'hubs:This report isn''t about a message.'; end if;
  if p_outcome = 'hub_suspended' and (select status from hubs where id = r.hub_id) <> 'suspended' then
    perform hub_review(p_actor, r.hub_id, 'suspend', 'Suspended after a report.');
  end if;
  if r.post_id is not null then
    update hub_posts set hidden = case when p_outcome = 'no_action' then null else 'removed' end where id = r.post_id
      and (p_outcome <> 'no_action' or hidden = 'reported');
  end if;
  -- One decision settles every open report about the same thing.
  update hub_reports set outcome = p_outcome, resolved_by = p_actor, resolved_at = now()
   where hub_id = r.hub_id and post_id is not distinct from r.post_id and outcome is null;
  perform hub_log(r.hub_id, p_actor, 'report_' || p_outcome);
end;
$$;

create function hub_save_category(p_actor uuid, p_category uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  perform hub_require_admin(p_actor);
  if exists (select 1 from hub_categories where id = p_category and is_driving) and (p ->> 'min_age')::int < 18 then
    raise exception 'hubs:Driving instruction is only for people aged 18 and over.';
  end if;
  if p_category is null then
    insert into hub_categories (kind, is_physical, name, icon, min_age, requirements)
    values (p ->> 'kind', p ->> 'kind' = 'shop' and coalesce((p ->> 'physical')::boolean, false), trim(p ->> 'name'), coalesce(nullif(trim(p ->> 'icon'), ''), '⭐'), (p ->> 'min_age')::int, nullif(trim(p ->> 'requirements'), '')) returning id into v_id;
  else
    update hub_categories set name = trim(p ->> 'name'), icon = coalesce(nullif(trim(p ->> 'icon'), ''), icon), min_age = (p ->> 'min_age')::int,
      requirements = nullif(trim(p ->> 'requirements'), ''), active = (p ->> 'active')::boolean where id = p_category returning id into v_id;
    if v_id is null then raise exception 'hubs:That category no longer exists.'; end if;
  end if;
  return v_id;
exception when unique_violation then raise exception 'hubs:There is already a category with that name.';
end;
$$;

-- ------------------------------------------------------------
-- 8. The shared link, and closing an account
-- ------------------------------------------------------------

/* What anyone with the link sees, logged in or not. Left out on purpose: schedule, area, sessions, files, discussion,
   and anything about members, not even how many there are. */
create function hub_public(p_hub uuid)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select hub_details(h) - 'schedule' - 'area' - 'members' - 'capacity' - 'status' - 'category_id' - 'discussion' - 'join_mode'
  from hubs h where h.id = p_hub and hub_is_listed(h);
$$;

/* Removes this person from the section and returns the stored files to delete. A hub that has payments keeps a bare,
   suspended row, because the payment records point to it. */
create function hub_remove_user(p_user uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_paths jsonb;
begin
  select coalesce(jsonb_agg(x.path), '[]') into v_paths from (
    select cover_path as path from hubs where organiser_id = p_user and cover_path is not null
    union all select m.storage_path from hub_materials m join hubs h on h.id = m.hub_id where h.organiser_id = p_user and m.storage_path is not null) x;
  delete from hub_posts where author_id = p_user;
  delete from hub_reports where reporter_id = p_user;
  delete from hub_members where profile_id = p_user;
  delete from hubs h where organiser_id = p_user and not exists (select 1 from subscriptions s where s.hub_id = h.id);
  delete from live_sessions l using hubs h where h.id = l.hub_id and h.organiser_id = p_user;
  delete from hub_sessions s using hubs h where h.id = s.hub_id and h.organiser_id = p_user;
  delete from hub_materials m using hubs h where h.id = m.hub_id and h.organiser_id = p_user;
  delete from hub_posts o using hubs h where h.id = o.hub_id and h.organiser_id = p_user;
  update hubs set status = 'suspended', summary = 'No longer available.', description = null, outline = null, requirements = null,
    area = null, schedule = null, cover_path = null, review_note = null where organiser_id = p_user;
  return v_paths;
end;
$$;

-- ------------------------------------------------------------
-- 9. Only the server may call any of this
-- ------------------------------------------------------------

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as name, p.prorettype = 'trigger'::regtype as is_trigger from pg_proc p
    where p.pronamespace = 'public'::regnamespace and (p.proname like 'hub\_%' or p.proname in ('guard_hub_enrolments', 'activate_paid_hub_member'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.name);
    if not f.is_trigger then execute format('grant execute on function %s to service_role', f.name); end if;
  end loop;
end $$;

-- ------------------------------------------------------------
-- 10. Starting categories. Administrators can add, rename and hide them.
-- ------------------------------------------------------------

insert into hub_categories (kind, name, icon, min_age, is_driving, requirements, sort) values
  ('hub', 'Driving Instruction', '🚗', 18, true, 'You must be 18 or over, and hold a valid provisional driving licence (PDL) before any practical driving lesson.', 10);
insert into hub_categories (kind, name, icon, sort) values
  ('hub', 'Road Safety Awareness', '🚦', 11),
  ('hub', 'Computer & Digital Skills', '💻', 20),
  ('hub', 'AI & Technology', '🤖', 21),
  ('hub', 'Entrepreneurship', '💼', 30),
  ('hub', 'Photography & Filmmaking', '📷', 40),
  ('hub', 'Public Speaking', '🎤', 50),
  ('hub', 'First Aid', '⛑️', 60),
  ('hub', 'Cooking & Baking', '🍳', 70),
  ('hub', 'Life Skills', '🌱', 80),
  ('hub', 'Bible Study', '📖', 90),
  ('hub', 'Special-Topic Tutorials', '💡', 95),
  ('community', 'Book Club', '📚', 10),
  ('community', 'Christian Fellowship', '🙏', 20),
  ('community', 'Bible Study Group', '📖', 21),
  ('community', 'Debate', '🗣️', 30),
  ('community', 'Photography', '📷', 40),
  ('community', 'Young Entrepreneurs', '💼', 50),
  ('community', 'Chess', '♟️', 60),
  ('community', 'Environment', '🌍', 70),
  ('community', 'Reading', '👓', 80);
insert into hub_categories (kind, name, icon, is_physical, sort) values
  ('shop', 'Printed Books', '📕', true, 10),
  ('shop', 'Digital Books', '📱', false, 20),
  ('shop', 'Videos', '🎬', false, 30);
