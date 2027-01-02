-- ============================================================================
-- Modern Talent Hub — ONE-SHOT DATABASE SETUP
--
-- Paste this whole file into the Supabase SQL Editor (the project whose URL is
-- NEXT_PUBLIC_SUPABASE_URL in Vercel) and click Run ONCE, on an EMPTY database.
-- It is the concatenation of, in order:
--   migrations/0001_init.sql, seed.sql, 0002 ... 0033 (every migration file, in order;
--   there is no 0014: it was removed before ever reaching production)
-- (the individual files remain the source of truth — regenerate this file if
-- they change). Running it twice will error on "already exists"; that's safe,
-- just don't re-run it. Already set up? Run only the newest migration files.
-- ============================================================================


-- ############################################################################
-- ## migrations/0001_init.sql
-- ############################################################################

-- Modern Talent Hub — production schema
-- Run this against a Supabase Postgres project (SQL Editor, or `supabase db push`).
-- Assumes Supabase Auth (auth.users) is enabled.

create extension if not exists "pgcrypto";

-- ============================================================
-- ROLES & PROFILES
-- ============================================================

create type user_role as enum ('student', 'teacher', 'admin');

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role user_role not null default 'student',
  full_name text not null,
  phone text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table student_profiles (
  profile_id uuid primary key references profiles(id) on delete cascade,
  grade text,
  school_name text,
  parent_phone text
);

create table teacher_profiles (
  profile_id uuid primary key references profiles(id) on delete cascade,
  bio text,
  specialty text,
  approved boolean not null default false,
  payout_method text not null default 'mpesa' check (payout_method in ('mpesa', 'bank')),
  mpesa_number text,
  bank_name text,
  bank_account text,
  wallet_balance numeric(12,2) not null default 0 check (wallet_balance >= 0)
);

-- Keep profiles.updated_at fresh
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger trg_profiles_updated_at
  before update on profiles
  for each row execute function set_updated_at();

-- Auto-create a profile row when a new auth user signs up.
-- Expects role/full_name to be passed in auth.users.raw_user_meta_data at signup.
create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_role user_role;
begin
  v_role := coalesce((new.raw_user_meta_data->>'role')::user_role, 'student');

  insert into profiles (id, role, full_name, phone)
  values (
    new.id,
    v_role,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'phone'
  );

  if v_role = 'student' then
    insert into student_profiles (profile_id, grade, school_name, parent_phone)
    values (new.id, new.raw_user_meta_data->>'grade', new.raw_user_meta_data->>'school_name', new.raw_user_meta_data->>'parent_phone');
  elsif v_role = 'teacher' then
    insert into teacher_profiles (profile_id, bio, specialty, mpesa_number)
    values (new.id, new.raw_user_meta_data->>'bio', new.raw_user_meta_data->>'specialty', new.raw_user_meta_data->>'phone');
  end if;

  return new;
end;
$$;

create trigger trg_on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ============================================================
-- CBC SUBJECTS & LESSONS
-- ============================================================

create table subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  color text not null default 'cyan',
  order_index int not null default 0
);

create table lessons (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references subjects(id) on delete cascade,
  teacher_id uuid references profiles(id) on delete set null,
  title text not null,
  description text,
  video_url text,
  status text not null default 'draft' check (status in ('draft', 'published')),
  order_index int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_lessons_updated_at
  before update on lessons
  for each row execute function set_updated_at();

create table lesson_materials (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references lessons(id) on delete cascade,
  file_name text not null,
  storage_path text not null,
  file_type text,
  file_size bigint,
  uploaded_at timestamptz not null default now()
);

create table assignments (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references lessons(id) on delete cascade,
  title text not null,
  instructions text,
  due_date timestamptz,
  max_score int not null default 100,
  created_at timestamptz not null default now()
);

create table assignment_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references assignments(id) on delete cascade,
  student_id uuid not null references profiles(id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  submitted_at timestamptz not null default now(),
  grade numeric,
  feedback text,
  graded_at timestamptz,
  unique (assignment_id, student_id)
);

-- ============================================================
-- CO-CURRICULAR MARKETPLACE (Sports / Martial Arts / Performing Arts & Music / Creative Tech & Mind Games)
-- ============================================================

create type activity_category as enum ('sports', 'martial', 'performing', 'creative');
create type billing_cycle as enum ('month', 'week', 'lesson', 'day', 'one-time', 'free');

create table activities (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references profiles(id) on delete cascade,
  category activity_category not null,
  activity_type text not null,
  sub_type text,
  title text not null,
  description text,
  level text,
  age_range text,
  location text,
  price numeric(10,2) not null default 0 check (price >= 0),
  billing billing_cycle not null default 'month',
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_activities_updated_at
  before update on activities
  for each row execute function set_updated_at();

create table activity_materials (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references activities(id) on delete cascade,
  file_name text not null,
  storage_path text not null,
  file_type text,
  file_size bigint,
  uploaded_at timestamptz not null default now()
);

-- ============================================================
-- SUBSCRIPTIONS, PAYMENTS & WALLET (real ledger — no simulated success)
-- ============================================================

create table subscriptions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references profiles(id) on delete cascade,
  activity_id uuid not null references activities(id) on delete cascade,
  teacher_id uuid not null references profiles(id) on delete cascade,
  status text not null default 'pending_payment'
    check (status in ('pending_payment', 'active', 'cancelled', 'expired')),
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  unique (student_id, activity_id)
);

create table payment_transactions (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references subscriptions(id) on delete cascade,
  student_id uuid not null references profiles(id),
  teacher_id uuid not null references profiles(id),
  amount numeric(10,2) not null check (amount >= 0),
  currency text not null default 'KES',
  provider text not null default 'mpesa',
  provider_reference text,
  checkout_request_id text,
  status text not null default 'pending' check (status in ('pending', 'completed', 'failed')),
  teacher_share numeric(10,2) not null default 0,
  platform_share numeric(10,2) not null default 0,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

-- One transaction row per Daraja STK push request. Combined with the
-- pending-only guard in the /api/mpesa/callback handler and the
-- old.status-is-distinct-from check below, this makes it impossible for a
-- retried/duplicated Safaricom callback to credit a teacher's wallet twice
-- for the same payment.
create unique index payment_transactions_checkout_request_id_key
  on payment_transactions (checkout_request_id)
  where checkout_request_id is not null;

create table withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references profiles(id) on delete cascade,
  amount numeric(10,2) not null check (amount > 0),
  method text not null default 'mpesa' check (method in ('mpesa', 'bank')),
  destination text not null,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'successful', 'failed', 'reversed')),
  requested_at timestamptz not null default now(),
  processed_at timestamptz,
  provider_reference text,
  notes text
);

-- Revenue split constants (kept in one place; also mirrored in application code)
-- teacher_share = amount * 0.70, platform_share = amount * 0.30

-- When a transaction is marked completed, atomically credit the teacher's wallet
-- and activate the subscription. This runs regardless of which code path updates
-- the row, so the wallet balance can never drift from the transaction ledger.
create or replace function handle_transaction_completed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'completed' and (old.status is distinct from 'completed') then
    new.teacher_share := round(new.amount * 0.70, 2);
    new.platform_share := round(new.amount - new.teacher_share, 2);
    new.completed_at := now();

    update teacher_profiles
      set wallet_balance = wallet_balance + new.teacher_share
      where profile_id = new.teacher_id;

    update subscriptions
      set status = 'active',
          current_period_end = case
            when (select billing from activities where id = subscriptions.activity_id) = 'month' then now() + interval '30 days'
            when (select billing from activities where id = subscriptions.activity_id) = 'week' then now() + interval '7 days'
            when (select billing from activities where id = subscriptions.activity_id) = 'day' then now() + interval '1 day'
            else null
          end
      where id = new.subscription_id;
  end if;
  return new;
end;
$$;

create trigger trg_transaction_completed
  before update on payment_transactions
  for each row execute function handle_transaction_completed();

-- Debit the teacher's wallet only once a withdrawal is actually sent by the
-- payout provider (never on request — a pending/processing request does not
-- move money). If a successful payout is later reversed (e.g. the provider
-- claws it back), credit the wallet back so the ledger always reflects what
-- the teacher can actually access.
create or replace function handle_withdrawal_status_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'successful' and (old.status is distinct from 'successful') then
    new.processed_at := now();
    update teacher_profiles
      set wallet_balance = wallet_balance - new.amount
      where profile_id = new.teacher_id and wallet_balance >= new.amount;
    if not found then
      raise exception 'Insufficient wallet balance for withdrawal %', new.id;
    end if;
  elsif new.status = 'failed' and old.status in ('pending', 'processing') then
    new.processed_at := now();
  elsif new.status = 'reversed' and old.status = 'successful' then
    new.processed_at := now();
    update teacher_profiles
      set wallet_balance = wallet_balance + new.amount
      where profile_id = new.teacher_id;
  end if;
  return new;
end;
$$;

create trigger trg_withdrawal_status_change
  before update on withdrawal_requests
  for each row execute function handle_withdrawal_status_change();

-- Prevent a teacher from requesting a withdrawal larger than their current balance.
create or replace function check_withdrawal_amount()
returns trigger language plpgsql as $$
declare
  v_balance numeric(12,2);
begin
  select wallet_balance into v_balance from teacher_profiles where profile_id = new.teacher_id;
  if v_balance is null or new.amount > v_balance then
    raise exception 'Withdrawal amount exceeds available wallet balance';
  end if;
  return new;
end;
$$;

create trigger trg_check_withdrawal_amount
  before insert on withdrawal_requests
  for each row execute function check_withdrawal_amount();

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

alter table profiles enable row level security;
alter table student_profiles enable row level security;
alter table teacher_profiles enable row level security;
alter table subjects enable row level security;
alter table lessons enable row level security;
alter table lesson_materials enable row level security;
alter table assignments enable row level security;
alter table assignment_submissions enable row level security;
alter table activities enable row level security;
alter table activity_materials enable row level security;
alter table subscriptions enable row level security;
alter table payment_transactions enable row level security;
alter table withdrawal_requests enable row level security;

create or replace function is_admin()
returns boolean language sql stable as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

-- profiles
create policy "profiles_select_own_or_admin" on profiles for select
  using (id = auth.uid() or is_admin());
create policy "profiles_update_own" on profiles for update
  using (id = auth.uid());
create policy "profiles_select_public_teacher" on profiles for select
  using (role = 'teacher');

-- student_profiles
create policy "student_profile_owner" on student_profiles for all
  using (profile_id = auth.uid() or is_admin());

-- teacher_profiles: owner full access; everyone else can read the public columns
-- (wallet_balance/payout fields are only ever selected server-side with the
-- service role, so no separate column-level policy is required here).
create policy "teacher_profile_owner" on teacher_profiles for all
  using (profile_id = auth.uid() or is_admin());
create policy "teacher_profile_public_read" on teacher_profiles for select
  using (true);

-- subjects: readable by any signed-in user; writable by admin only
create policy "subjects_read_all" on subjects for select using (auth.role() = 'authenticated');
create policy "subjects_admin_write" on subjects for all using (is_admin());

-- lessons: published lessons readable by all signed-in users; owning teacher full access
create policy "lessons_read_published_or_own" on lessons for select
  using (status = 'published' or teacher_id = auth.uid() or is_admin());
create policy "lessons_teacher_write" on lessons for insert
  with check (teacher_id = auth.uid());
create policy "lessons_teacher_update" on lessons for update
  using (teacher_id = auth.uid() or is_admin());
create policy "lessons_teacher_delete" on lessons for delete
  using (teacher_id = auth.uid() or is_admin());

-- lesson_materials follow the parent lesson's visibility
create policy "lesson_materials_read" on lesson_materials for select
  using (exists (
    select 1 from lessons l where l.id = lesson_id
    and (l.status = 'published' or l.teacher_id = auth.uid() or is_admin())
  ));
create policy "lesson_materials_teacher_write" on lesson_materials for all
  using (exists (select 1 from lessons l where l.id = lesson_id and l.teacher_id = auth.uid()));

-- assignments follow the parent lesson
create policy "assignments_read" on assignments for select
  using (exists (
    select 1 from lessons l where l.id = lesson_id
    and (l.status = 'published' or l.teacher_id = auth.uid() or is_admin())
  ));
create policy "assignments_teacher_write" on assignments for all
  using (exists (select 1 from lessons l where l.id = lesson_id and l.teacher_id = auth.uid()));

-- assignment_submissions: student owns their submission; teacher of the lesson can read/grade
create policy "submissions_student_insert" on assignment_submissions for insert
  with check (student_id = auth.uid());
create policy "submissions_student_read_own" on assignment_submissions for select
  using (student_id = auth.uid());
-- Students may replace their own file up until it has been graded.
create policy "submissions_student_update_own" on assignment_submissions for update
  using (student_id = auth.uid() and grade is null);
create policy "submissions_teacher_read_grade" on assignment_submissions for select
  using (exists (
    select 1 from assignments a join lessons l on l.id = a.lesson_id
    where a.id = assignment_id and l.teacher_id = auth.uid()
  ));
create policy "submissions_teacher_update_grade" on assignment_submissions for update
  using (exists (
    select 1 from assignments a join lessons l on l.id = a.lesson_id
    where a.id = assignment_id and l.teacher_id = auth.uid()
  ));

-- activities: published readable by all signed-in users; owning teacher full access
create policy "activities_read_published_or_own" on activities for select
  using (status = 'published' or teacher_id = auth.uid() or is_admin());
create policy "activities_teacher_write" on activities for insert
  with check (teacher_id = auth.uid());
create policy "activities_teacher_update" on activities for update
  using (teacher_id = auth.uid() or is_admin());
create policy "activities_teacher_delete" on activities for delete
  using (teacher_id = auth.uid() or is_admin());

create policy "activity_materials_read" on activity_materials for select
  using (exists (
    select 1 from activities a where a.id = activity_id
    and (a.status = 'published' or a.teacher_id = auth.uid() or is_admin())
  ));
create policy "activity_materials_teacher_write" on activity_materials for all
  using (exists (select 1 from activities a where a.id = activity_id and a.teacher_id = auth.uid()));

-- subscriptions: student and teacher can read their own; student can create a
-- pending_payment row for themselves, but only server code (service role) may
-- ever move a subscription to 'active' — see handle_transaction_completed().
create policy "subscriptions_student_read" on subscriptions for select
  using (student_id = auth.uid() or teacher_id = auth.uid() or is_admin());
-- Clients may only ever create a subscription in "pending_payment" state —
-- flipping it to "active" happens exclusively via the service role, either
-- from handle_transaction_completed() after a real M-Pesa payment, or from
-- the enrolFree server action for genuinely free (price = 0) activities.
create policy "subscriptions_student_insert" on subscriptions for insert
  with check (student_id = auth.uid() and status = 'pending_payment');

-- payment_transactions: read-only for the parties involved; all writes happen
-- server-side with the service role key (see /api/mpesa routes) so a client
-- can never fabricate a "completed" payment.
create policy "transactions_read_own" on payment_transactions for select
  using (student_id = auth.uid() or teacher_id = auth.uid() or is_admin());

-- withdrawal_requests: teacher can create + read their own; status changes are
-- restricted to the service role (admin/payout processing), never the teacher.
create policy "withdrawals_teacher_read" on withdrawal_requests for select
  using (teacher_id = auth.uid() or is_admin());
create policy "withdrawals_teacher_insert" on withdrawal_requests for insert
  with check (teacher_id = auth.uid());

-- ============================================================
-- STORAGE BUCKETS
-- ============================================================

insert into storage.buckets (id, name, public)
values
  ('lesson-materials', 'lesson-materials', false),
  ('activity-materials', 'activity-materials', false),
  ('assignment-submissions', 'assignment-submissions', false),
  ('avatars', 'avatars', true)
on conflict (id) do nothing;

-- Teachers manage files under their own lesson/activity folders (path prefix = lesson_id/activity_id).
create policy "lesson_materials_storage_teacher" on storage.objects for all
  using (bucket_id = 'lesson-materials' and exists (
    select 1 from lessons l where l.id::text = (storage.foldername(name))[1] and l.teacher_id = auth.uid()
  ));
create policy "lesson_materials_storage_read" on storage.objects for select
  using (bucket_id = 'lesson-materials' and auth.role() = 'authenticated');

create policy "activity_materials_storage_teacher" on storage.objects for all
  using (bucket_id = 'activity-materials' and exists (
    select 1 from activities a where a.id::text = (storage.foldername(name))[1] and a.teacher_id = auth.uid()
  ));
create policy "activity_materials_storage_read" on storage.objects for select
  using (bucket_id = 'activity-materials' and auth.role() = 'authenticated');

-- Students upload/read their own submissions; the lesson's teacher can read them.
create policy "submissions_storage_student" on storage.objects for all
  using (bucket_id = 'assignment-submissions' and (storage.foldername(name))[2] = auth.uid()::text);
create policy "submissions_storage_teacher_read" on storage.objects for select
  using (bucket_id = 'assignment-submissions' and exists (
    select 1 from assignments a join lessons l on l.id = a.lesson_id
    where a.id::text = (storage.foldername(name))[1] and l.teacher_id = auth.uid()
  ));

create policy "avatars_public_read" on storage.objects for select using (bucket_id = 'avatars');
create policy "avatars_owner_write" on storage.objects for all
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ############################################################################
-- ## seed.sql
-- ############################################################################

-- Seed data preserving the real content model from the original MTH prototype.
-- Run after 0001_init.sql. Safe to re-run (idempotent on name).

insert into subjects (name, color, order_index) values
  ('Mathematics', 'cyan', 1),
  ('English', 'orange', 2),
  ('Kiswahili', 'red', 3),
  ('Science & Technology', 'blue', 4),
  ('Social Studies', 'cyan', 5),
  ('Christian Religious Education', 'orange', 6),
  ('Agriculture', 'red', 7),
  ('Creative Arts', 'blue', 8)
on conflict (name) do nothing;

-- Co-curricular categories/activities are represented directly as `activities.category`
-- and `activities.activity_type` values (enforced by the activity_category enum and
-- validated in the app's activity form). The full set offered through Modern Talent Hub:
--
--   sports     -> skating, football, archery, rugby, tennis, athletics, swimming
--   martial    -> karate, kenpo, taekwondo, judo, kungfu, kickboxing, othermartial
--   performing -> ballet, moderndance, gymnastics, music (sub_type: Piano/Guitar/Drums/Violin)
--   creative   -> coding, robotics, artcraft, chess
--
-- These aren't a separate lookup table because each activity is a real, teacher-owned
-- listing (title, price, billing cycle) rather than a static catalog entry — teachers
-- create them from the dashboard, choosing category + activity type from this fixed set
-- (see lib/constants.ts ACTIVITY_CATEGORIES, kept in sync with this comment).

-- ############################################################################
-- ## migrations/0002_coach_activation_fee.sql
-- ############################################################################

-- Modern Talent Hub — dynamic coach activation fee
-- Run after 0001_init.sql (SQL Editor, or `supabase db push`).
--
-- Adds:
--   1. platform_settings          admin-editable key/value config (holds the activation fee)
--   2. platform_settings_history  audit trail of every value change
--   3. coach_activation_payments  ledger of activation STK pushes (one row per attempt)
--   4. teacher_profiles.activated set only by a confirmed M-Pesa payment
--
-- The fee is NOT seeded on purpose: no price is invented for you. Until an admin
-- sets it at /admin/settings, the activation endpoint answers "fee not set" (503)
-- instead of charging a made-up amount.

-- ============================================================
-- PLATFORM SETTINGS
-- ============================================================

create table platform_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references profiles(id) on delete set null,
  -- Daraja's Amount must be a whole number of shillings; M-Pesa caps a single
  -- transaction at 250,000. Enforced here so a bad value can never be stored,
  -- whichever code path (or manual SQL) writes it.
  constraint coach_activation_fee_valid check (
    key <> 'coach_activation_fee_kes'
    or (case when value::text ~ '^[0-9]{1,6}$'
             then value::text::int between 1 and 250000
             else false end)
  )
);

comment on table platform_settings is
  'Admin-editable platform configuration. Key coach_activation_fee_kes = coach activation price in whole KES.';

create table platform_settings_history (
  id bigint generated always as identity primary key,
  key text not null,
  old_value jsonb,
  new_value jsonb not null,
  changed_by uuid references profiles(id) on delete set null,
  changed_at timestamptz not null default now()
);

create index platform_settings_history_key_changed_at_idx
  on platform_settings_history (key, changed_at desc);

-- Stamp who/when on every write (auth.uid() is null for service-role/SQL writes).
create or replace function stamp_platform_setting()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

create trigger trg_platform_settings_stamp
  before insert or update on platform_settings
  for each row execute function stamp_platform_setting();

create or replace function log_platform_setting_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.value is distinct from old.value then
    insert into platform_settings_history (key, old_value, new_value, changed_by)
    values (
      new.key,
      case when tg_op = 'UPDATE' then old.value else null end,
      new.value,
      auth.uid()
    );
  end if;
  return new;
end;
$$;

create trigger trg_platform_settings_history
  after insert or update on platform_settings
  for each row execute function log_platform_setting_change();

alter table platform_settings enable row level security;
alter table platform_settings_history enable row level security;

-- Admin only. The server reads the fee for coaches with the service role, so
-- coaches never need (or get) direct read access to this table.
create policy "platform_settings_admin_all" on platform_settings for all
  using (is_admin()) with check (is_admin());
create policy "platform_settings_history_admin_read" on platform_settings_history for select
  using (is_admin());

-- ============================================================
-- COACH ACTIVATION STATE
-- ============================================================

alter table teacher_profiles
  add column activated boolean not null default false,
  add column activated_at timestamptz;

-- Optional: grandfather coaches who were already approved before this fee existed.
-- Left commented out — that's a business decision, not a technical one.
-- update teacher_profiles set activated = true, activated_at = now() where approved;

-- teacher_profiles has an owner "for all" RLS policy (0001), so without this a
-- coach could flip their own `activated` flag from the browser and skip the fee.
-- Only the payment system (service role / SQL) may change it.
create or replace function guard_teacher_activation_columns()
returns trigger language plpgsql as $$
begin
  if (new.activated is distinct from old.activated
      or new.activated_at is distinct from old.activated_at)
     and auth.role() in ('anon', 'authenticated') then
    raise exception 'Coach activation can only be changed by a confirmed payment.';
  end if;
  return new;
end;
$$;

create trigger trg_guard_teacher_activation
  before update on teacher_profiles
  for each row execute function guard_teacher_activation_columns();

-- ============================================================
-- ACTIVATION PAYMENTS
-- ============================================================

create table coach_activation_payments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references profiles(id) on delete cascade,
  -- The fee actually charged: a snapshot of platform_settings at request time,
  -- so later price changes never rewrite history.
  amount numeric(10,2) not null check (amount >= 1),
  currency text not null default 'KES',
  phone text not null,
  status text not null default 'pending'
    check (status in ('pending', 'completed', 'failed', 'expired')),
  checkout_request_id text,
  merchant_request_id text,
  provider_reference text,
  result_desc text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

-- One row per Daraja request; a retried callback can never match twice.
create unique index coach_activation_payments_checkout_key
  on coach_activation_payments (checkout_request_id)
  where checkout_request_id is not null;

-- At most one in-flight prompt per coach, and at most one successful payment
-- (a coach can't be charged for activation twice through the normal flow).
create unique index coach_activation_payments_one_pending
  on coach_activation_payments (teacher_id) where status = 'pending';
create unique index coach_activation_payments_one_completed
  on coach_activation_payments (teacher_id) where status = 'completed';

create or replace function handle_activation_completed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'completed' and (old.status is distinct from 'completed') then
    new.completed_at := now();
    update teacher_profiles
      set activated = true,
          activated_at = coalesce(activated_at, now())
      where profile_id = new.teacher_id;
  end if;
  return new;
end;
$$;

create trigger trg_activation_completed
  before update on coach_activation_payments
  for each row execute function handle_activation_completed();

alter table coach_activation_payments enable row level security;

-- Read-only for the coach and admins; every write is server-side (service role)
-- so a "completed" payment can't be forged from the browser.
create policy "activation_payments_read_own" on coach_activation_payments for select
  using (teacher_id = auth.uid() or is_admin());

-- ############################################################################
-- ## migrations/0003_payments_toggle.sql
-- ############################################################################

-- Modern Talent Hub — global payments on/off switch
-- Run after 0002_coach_activation_fee.sql.
--
-- While payments_enabled is false the whole app is free: coaches activate
-- without paying, students enrol in any published activity without paying,
-- and the M-Pesa STK Push endpoints refuse to start a charge. Flip it on at
-- /admin/settings when you're ready to take payments — no code change.
--
-- Safe default: a missing row is treated as "payments off".

alter table platform_settings
  add constraint payments_enabled_valid check (
    key <> 'payments_enabled' or jsonb_typeof(value) = 'boolean'
  );

insert into platform_settings (key, value)
values ('payments_enabled', 'false'::jsonb)
on conflict (key) do nothing;

-- ############################################################################
-- ## migrations/0004_lock_down_roles.sql
-- ############################################################################

-- Modern Talent Hub — close the self-promote-to-admin holes
-- Run after 0003_payments_toggle.sql. RUN THIS BEFORE GOING PUBLIC.
--
-- Two ways existed for anyone to become an admin using only the public anon key:
--   1. Signup:  supabase.auth.signUp({ options: { data: { role: 'admin' } } })
--      handle_new_user() cast that client-supplied metadata straight into the enum.
--   2. Update:  the "profiles_update_own" RLS policy has no column restriction, so a
--      signed-in user could run  update profiles set role = 'admin'  on themselves.
--
-- After this migration the only ways to get an admin are SQL / the service role
-- (see the README, "Creating the first admin").

-- ------------------------------------------------------------
-- 1. Signup: only 'student' and 'teacher' are ever accepted from metadata.
--    Anything else (including 'admin' or garbage that would make the enum cast
--    throw) becomes 'student'. Body is otherwise identical to 0001.
-- ------------------------------------------------------------
create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_role user_role;
begin
  v_role := case new.raw_user_meta_data->>'role'
    when 'teacher' then 'teacher'::user_role
    else 'student'::user_role
  end;

  insert into profiles (id, role, full_name, phone)
  values (
    new.id,
    v_role,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'phone'
  );

  if v_role = 'student' then
    insert into student_profiles (profile_id, grade, school_name, parent_phone)
    values (new.id, new.raw_user_meta_data->>'grade', new.raw_user_meta_data->>'school_name', new.raw_user_meta_data->>'parent_phone');
  elsif v_role = 'teacher' then
    insert into teacher_profiles (profile_id, bio, specialty, mpesa_number)
    values (new.id, new.raw_user_meta_data->>'bio', new.raw_user_meta_data->>'specialty', new.raw_user_meta_data->>'phone');
  end if;

  return new;
end;
$$;

-- ------------------------------------------------------------
-- 2. Updates: a role can never be changed from a browser session, by anyone
--    (admins included — the app has no role-management feature). Direct SQL
--    (SQL Editor / psql) and the service role are unaffected: auth.role() is
--    null there, or 'service_role'.
-- ------------------------------------------------------------
create or replace function guard_profile_role()
returns trigger language plpgsql as $$
begin
  if new.role is distinct from old.role and auth.role() in ('anon', 'authenticated') then
    raise exception 'A profile role can only be changed with SQL or the service role.';
  end if;
  return new;
end;
$$;

create trigger trg_guard_profile_role
  before update on profiles
  for each row execute function guard_profile_role();

-- ------------------------------------------------------------
-- 3. AUDIT — do this now. If the hole was exploited before this migration,
--    the attacker is already an admin and still will be after it. List every
--    admin and confirm each one is really you or someone you trust:
--
--      select p.id, u.email, p.full_name, p.created_at
--      from profiles p join auth.users u on u.id = p.id
--      where p.role = 'admin'
--      order by p.created_at;
--
--    Demote anyone unexpected (runs fine from the SQL Editor):
--
--      update profiles set role = 'student' where id = '<uuid from above>';
--
--    Then check what an unexpected admin could have done: teachers approved
--    (teacher_profiles.approved), and withdrawal_requests moved out of
--    'pending' (processed_at is set on those).
-- ------------------------------------------------------------

-- ############################################################################
-- ## migrations/0005_registration_codes.sql
-- ############################################################################

-- Modern Talent Hub — 5-digit email verification codes for registration
-- Run after 0004_lock_down_roles.sql.
--
-- Supabase's own email OTP can't be 5 digits (minimum is 6), so registration
-- verification is handled by our server routes:
--   POST /api/auth/send-code            issues + emails a code
--   POST /api/auth/verify-registration  checks the code, THEN creates the account
--
-- The auth user is only created after the code is proven, so nobody can
-- pre-register (squat) someone else's email address.
--
-- Everything below is reachable ONLY with the service role: RLS is on with no
-- policies, and the functions are revoked from anon/authenticated. A 5-digit
-- code has just 90,000 possibilities, so security rests on these limits:
--   * codes are stored as an HMAC (keyed with a server secret), never in clear
--   * a code expires after 10 minutes
--   * at most 5 wrong guesses per code, counted atomically in the database
--   * one new code per email per 60s, at most 5 per hour
--   * per-IP request limits (hit_rate_limit)

create table registration_codes (
  email text primary key,                 -- lower-cased
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  send_count int not null default 1,
  window_start timestamptz not null default now(),
  last_sent_at timestamptz not null default now()
);

create table auth_rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  hits int not null default 0
);

alter table registration_codes enable row level security;
alter table auth_rate_limits enable row level security;
-- (no policies on purpose: anon/authenticated can read and write nothing)

-- Is this email already registered, and has it been confirmed?
create or replace function auth_email_status(p_email text)
returns table (id uuid, confirmed boolean)
language sql security definer set search_path = public as $$
  select u.id, (u.email_confirmed_at is not null)
  from auth.users u
  where lower(u.email) = lower(trim(p_email))
  limit 1;
$$;

-- Fixed-window counter. Returns true while under the limit.
create or replace function hit_rate_limit(p_key text, p_max int, p_window_seconds int)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_hits int;
begin
  delete from auth_rate_limits where window_start < now() - interval '1 day';

  insert into auth_rate_limits as l (key, window_start, hits)
  values (p_key, now(), 1)
  on conflict (key) do update set
    hits = case when l.window_start < now() - make_interval(secs => p_window_seconds)
                then 1 else l.hits + 1 end,
    window_start = case when l.window_start < now() - make_interval(secs => p_window_seconds)
                        then now() else l.window_start end
  returning l.hits into v_hits;

  return v_hits <= p_max;
end;
$$;

-- Store a fresh code for an email (replacing any previous one, which stops
-- working). Enforces the 60s cooldown and the 5-per-hour cap.
-- status: 'ok' | 'cooldown' | 'limit'; retry_after = seconds to wait.
create or replace function issue_registration_code(p_email text, p_code_hash text, p_ttl_seconds int default 600)
returns table (status text, retry_after int)
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(trim(p_email));
  r registration_codes%rowtype;
  v_wait int;
begin
  select * into r from registration_codes where email = v_email for update;

  if found then
    v_wait := ceil(extract(epoch from (r.last_sent_at + interval '60 seconds' - now())))::int;
    if v_wait > 0 then
      return query select 'cooldown'::text, v_wait;
      return;
    end if;

    if r.window_start > now() - interval '1 hour' and r.send_count >= 5 then
      return query select 'limit'::text,
        ceil(extract(epoch from (r.window_start + interval '1 hour' - now())))::int;
      return;
    end if;

    update registration_codes set
      code_hash = p_code_hash,
      expires_at = now() + make_interval(secs => p_ttl_seconds),
      attempts = 0,
      last_sent_at = now(),
      send_count = case when window_start > now() - interval '1 hour' then send_count + 1 else 1 end,
      window_start = case when window_start > now() - interval '1 hour' then window_start else now() end
    where email = v_email;
  else
    begin
      insert into registration_codes (email, code_hash, expires_at)
      values (v_email, p_code_hash, now() + make_interval(secs => p_ttl_seconds));
    exception when unique_violation then
      -- two requests raced to create the first row; the other one won
      return query select 'cooldown'::text, 60;
      return;
    end;
  end if;

  return query select 'ok'::text, 0;
end;
$$;

-- Check a code. The row is locked, so parallel guesses can't dodge the attempt
-- counter. Returns 'ok' (code is consumed), 'invalid', 'expired', 'locked'
-- (5 wrong guesses — a new code is required) or 'none' (no code requested).
create or replace function verify_registration_code(p_email text, p_code_hash text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(trim(p_email));
  r registration_codes%rowtype;
begin
  select * into r from registration_codes where email = v_email for update;

  if not found then return 'none'; end if;
  if r.expires_at <= now() then return 'expired'; end if;
  if r.attempts >= 5 then return 'locked'; end if;

  if r.code_hash = p_code_hash then
    delete from registration_codes where email = v_email;
    return 'ok';
  end if;

  update registration_codes set attempts = attempts + 1 where email = v_email;
  return 'invalid';
end;
$$;

-- Supabase grants EXECUTE on new public functions to anon/authenticated by
-- default. These must be callable by the server (service role) only.
revoke all on function auth_email_status(text) from public, anon, authenticated;
revoke all on function hit_rate_limit(text, int, int) from public, anon, authenticated;
revoke all on function issue_registration_code(text, text, int) from public, anon, authenticated;
revoke all on function verify_registration_code(text, text) from public, anon, authenticated;

grant execute on function auth_email_status(text) to service_role;
grant execute on function hit_rate_limit(text, int, int) to service_role;
grant execute on function issue_registration_code(text, text, int) to service_role;
grant execute on function verify_registration_code(text, text) to service_role;

-- ############################################################################
-- ## migrations/0006_teacher_approval_enforcement.sql
-- ############################################################################

-- Modern Talent Hub — enforce teacher approval in the database
-- Run after 0005_registration_codes.sql.
--
-- Rule: a teacher cannot create or change lessons/activities until an admin has
-- approved them (teacher_profiles.approved). The app already hides the teacher
-- area from unapproved teachers and checks this in its create actions; this
-- trigger makes the rule hold even for someone who skips the app and calls the
-- database API directly with their own login.
--
-- Not affected: admins, the service role, and the SQL Editor (none of those are
-- an 'authenticated' end-user session).

create or replace function require_approved_teacher()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.role() = 'authenticated'
     and not is_admin()
     and not exists (
       select 1 from teacher_profiles
       where profile_id = auth.uid() and approved
     ) then
    raise exception 'Your teacher account has not been approved yet.';
  end if;
  return new;
end;
$$;

create trigger trg_lessons_require_approved_teacher
  before insert or update on lessons
  for each row execute function require_approved_teacher();

create trigger trg_activities_require_approved_teacher
  before insert or update on activities
  for each row execute function require_approved_teacher();

-- ############################################################################
-- ## migrations/0007_fix_is_admin_recursion.sql
-- ############################################################################

-- Modern Talent Hub — fix "stack depth limit exceeded" on admin actions
-- Run after 0006_teacher_approval_enforcement.sql. Safe to run more than once.
--
-- Bug: is_admin() (from 0001) reads the profiles table, but profiles has its own
-- row-level-security policy that calls is_admin() again. When Postgres has to
-- evaluate that policy for a row that isn't the caller's own, it re-enters
-- is_admin() forever and aborts with "stack depth limit exceeded". Admin
-- actions that WRITE (approving a teacher, updating settings, processing
-- withdrawals) hit it; plain reads mostly dodge it.
--
-- Fix: run is_admin() with the owner's rights (SECURITY DEFINER) so its lookup on
-- profiles bypasses those policies and the recursion never starts. It still
-- answers only "is the CURRENT signed-in user an admin?" — auth.uid() is read
-- from the caller's login, not from the function owner — and returns just a
-- boolean. CREATE OR REPLACE keeps every policy that already uses it.

create or replace function is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

-- ############################################################################
-- ## migrations/0008_live_sessions.sql
-- ############################################################################

-- Modern Talent Hub — live classes (lessons + activities)
-- Run after 0007_fix_is_admin_recursion.sql.
--
-- Adds two NEW tables and touches nothing that already exists:
--   live_sessions              one row per live class, attached to EITHER a lesson
--                              OR an activity (a lesson/activity "is live" simply
--                              because it has a live_sessions row)
--   live_session_participants  the students who joined a session
--
-- The video itself is provided by an external service (Daily); this table only
-- stores the schedule, status and the provider's room name.
--
-- Security model: clients can only READ (policies below). Every write — create,
-- start, end, join, remove — goes through server code that checks who is asking
-- (owning approved teacher, enrolled student, admin) and then writes with the
-- service role, so status and participant rows can't be forged from a browser.

create table live_sessions (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('lesson', 'activity')),
  lesson_id uuid references lessons(id) on delete cascade,
  activity_id uuid references activities(id) on delete cascade,
  teacher_id uuid not null references profiles(id) on delete cascade,
  scheduled_at timestamptz not null,
  duration_minutes int not null check (duration_minutes between 5 and 240),
  status text not null default 'scheduled' check (status in ('scheduled', 'live', 'ended')),
  room_name text,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  constraint live_sessions_one_parent check (
    (kind = 'lesson' and lesson_id is not null and activity_id is null)
    or (kind = 'activity' and activity_id is not null and lesson_id is null)
  )
);

-- A lesson or activity has at most one live session.
create unique index live_sessions_lesson_key on live_sessions (lesson_id) where lesson_id is not null;
create unique index live_sessions_activity_key on live_sessions (activity_id) where activity_id is not null;
create index live_sessions_teacher_idx on live_sessions (teacher_id, scheduled_at desc);

create table live_session_participants (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references live_sessions(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_joined_at timestamptz not null default now(),
  unique (session_id, profile_id)
);

create index live_session_participants_session_idx on live_session_participants (session_id);

alter table live_sessions enable row level security;
alter table live_session_participants enable row level security;

-- Read: the owning teacher, admins, and students — but only once the parent
-- lesson/activity is published (the same visibility rule as the lesson itself).
create policy "live_sessions_read" on live_sessions for select using (
  teacher_id = auth.uid()
  or is_admin()
  or (lesson_id is not null and exists (
        select 1 from lessons l where l.id = lesson_id and l.status = 'published'))
  or (activity_id is not null and exists (
        select 1 from activities a where a.id = activity_id and a.status = 'published'))
);

-- Participants: a student sees their own row; the session's teacher and admins see all.
create policy "live_participants_read" on live_session_participants for select using (
  profile_id = auth.uid()
  or is_admin()
  or exists (select 1 from live_sessions s where s.id = session_id and s.teacher_id = auth.uid())
);

-- (No insert/update/delete policies on purpose: see the security model above.)

-- ############################################################################
-- ## migrations/0009_delete_user_identities.sql
-- ############################################################################

-- Account deletion, "scrub" path: remove a person's login identities (for example the
-- Google name/email copy Supabase keeps in auth.identities) and their open sessions.
--
-- Supabase has no admin API for this, so the server-side deletion code
-- (app/account/actions.ts) calls this function with the service-role key. Normal
-- (hard) deletions don't need it: deleting the auth user removes its identities.
--
-- Safe to run more than once. Nobody but the service role can call it.

create or replace function delete_user_identities(p_user_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from auth.identities where user_id = p_user_id;
  -- Also ends every signed-in session for that user (refresh tokens go with them).
  delete from auth.sessions where user_id = p_user_id;
end;
$$;

revoke all on function delete_user_identities(uuid) from public, anon, authenticated;
grant execute on function delete_user_identities(uuid) to service_role;

-- ############################################################################
-- ## migrations/0010_age_and_guardian_consent.sql
-- ############################################################################

-- Modern Talent Hub — Stage 2: age check and parent/guardian consent.
-- Run after 0009_delete_user_identities.sql.
--
-- Everyone gives a date of birth. Anyone under 18 (Kenya's Data Protection Act treats
-- them as children) needs a parent or guardian to approve through an emailed link before
-- they can use the app. Nothing existing is changed or deleted: people who already have
-- an account simply have no age record yet, and are asked for one at their next login.
--
-- Security model: these tables are WRITTEN ONLY by server code (service role). A signed-in
-- user can read their own age record, so the app can show the right screen, but no
-- policy lets anyone insert or update, so nobody can approve themselves.

create table age_records (
  profile_id         uuid primary key references profiles(id) on delete cascade,
  date_of_birth      date not null,
  guardian_email     text,
  consent_status     text not null check (consent_status in ('not_required', 'pending', 'granted', 'declined')),
  consent_decided_at timestamptz,
  created_at         timestamptz not null default now(),
  -- A guardian is on record for every status except "not_required" (adults).
  constraint age_records_guardian_present check (consent_status = 'not_required' or guardian_email is not null)
);

alter table age_records enable row level security;

create policy "age_records_read_own" on age_records for select
  using (profile_id = auth.uid());

-- One row per consent email sent. Only a one-way hash of the secret in the email link is
-- stored, so a database leak cannot be used to approve anyone.
create table guardian_consent_requests (
  id             uuid primary key default gen_random_uuid(),
  profile_id     uuid not null references profiles(id) on delete cascade,
  guardian_email text not null,
  token_hash     text not null unique,
  expires_at     timestamptz not null,
  decided_at     timestamptz,
  decision       text check (decision in ('approved', 'declined')),
  created_at     timestamptz not null default now()
);

create index guardian_consent_requests_profile_idx on guardian_consent_requests (profile_id);

-- RLS on with NO policies: only the service role (server code) can touch it.
alter table guardian_consent_requests enable row level security;

-- Records the guardian's decision. Atomic: the request is checked and consumed, and the
-- child's status updated, in one transaction. Returns one of:
--   approved | declined   the decision was recorded
--   used | expired        the link was already used / is too old
--   invalid               unknown link, bad decision, or the request is no longer current
--                         (for example the child changed the guardian's email address)
create or replace function decide_guardian_consent(p_token_hash text, p_decision text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  r guardian_consent_requests;
begin
  if p_decision is null or p_decision not in ('approved', 'declined') then
    return 'invalid';
  end if;

  select * into r from guardian_consent_requests where token_hash = p_token_hash for update;
  if not found then return 'invalid'; end if;
  if r.decided_at is not null then return 'used'; end if;
  if r.expires_at < now() then return 'expired'; end if;

  -- Only the CURRENT request for a still-pending account counts.
  if not exists (
    select 1 from age_records
    where profile_id = r.profile_id
      and consent_status = 'pending'
      and lower(guardian_email) = lower(r.guardian_email)
  ) then
    return 'invalid';
  end if;

  update guardian_consent_requests set decided_at = now(), decision = p_decision where id = r.id;

  update age_records
  set consent_status = case when p_decision = 'approved' then 'granted' else 'declined' end,
      consent_decided_at = now()
  where profile_id = r.profile_id;

  return p_decision;
end;
$$;

revoke all on function decide_guardian_consent(text, text) from public, anon, authenticated;
grant execute on function decide_guardian_consent(text, text) to service_role;

-- ############################################################################
-- ## migrations/0011_messaging.sql
-- ############################################################################

-- Modern Talent Hub — student ↔ teacher messaging, with PDF homework attachments.
-- Run after 0010_age_and_guardian_consent.sql. Adds NEW objects only; nothing existing is changed.
--
-- Who may talk to whom (decided with the site owner):
--   * The ONLY student–teacher relationship is an ACTIVE activity subscription, and the database
--     checks that it belongs to exactly this student, this activity and this activity's teacher.
--     "Active" = status 'active' and not past current_period_end (an empty end date — free,
--     one-time and per-lesson billing — stays active until the subscription is cancelled).
--     A published lesson on its own is NOT a relationship.
--   * Both people must have an approved account (age_cleared(): an adult, or an under-18 whose
--     parent or guardian approved the account under 0010). There is no separate messaging consent.
--   * A STUDENT can start a conversation with the teacher of an activity they are actively
--     subscribed to.
--   * A TEACHER can start a conversation with an actively subscribed student only if that student
--     is 18 or over (Kenyan date, worked out at the moment of the attempt). With an under-18
--     student the teacher never starts: they can write only after the student has sent the first
--     message in the conversation.
--   * When the subscription ends (or the teacher loses approval) nothing is deleted: no new
--     conversation can be started and existing ones become read-only.
--   * No student-to-student or teacher-to-teacher conversations. Admins get NO in-app access to
--     messages or attachments.
--
-- Security model — the same one live_sessions and age_records use:
--   * Clients can only READ, and only conversations they are one of the two people in
--     (policies below). There are NO insert/update/delete policies, and table privileges are
--     revoked as well, so nothing can be written from a browser.
--   * Every write goes through the server, which works out who is asking from their login and
--     calls the functions below with the service role. The functions re-check every rule in the
--     database itself, so a bug in application code cannot open a conversation that the rules
--     forbid.
--   * PDFs live in a PRIVATE bucket with a 10 MB / PDF-only limit and NO storage policies, so a
--     browser can neither list, read nor upload there. The server issues one-time upload links
--     for server-chosen paths and short-lived download links after checking membership.

-- ------------------------------------------------------------
-- Tables
-- ------------------------------------------------------------

create table conversations (
  id              uuid primary key default gen_random_uuid(),
  student_id      uuid not null references profiles(id) on delete cascade,
  teacher_id      uuid not null references profiles(id) on delete cascade,
  created_at      timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  constraint conversations_two_people check (student_id <> teacher_id),
  -- One conversation per student–teacher pair, so a thread and its files stay together.
  unique (student_id, teacher_id)
);

create index conversations_student_idx on conversations (student_id, last_message_at desc);
create index conversations_teacher_idx on conversations (teacher_id, last_message_at desc);

create table messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  sender_id       uuid not null references profiles(id) on delete cascade,
  -- 'homework' can only be sent by the teacher, 'submission' only by the student (enforced in send_message).
  kind            text not null default 'message' check (kind in ('message', 'homework', 'submission')),
  body            text not null default '' check (char_length(body) <= 2000),
  attachment_path text,
  attachment_name text,
  attachment_size bigint,
  created_at      timestamptz not null default now(),
  -- At least one visible character. (btrim alone would let newlines and tabs through, and \s misses
  -- the non-breaking space, zero-width space and ideographic space — all of which look blank.)
  constraint messages_has_content check (body ~ '[^\s\u00a0\u200b\u3000]' or attachment_path is not null),
  constraint messages_attachment_all_or_none check (
    (attachment_path is null) = (attachment_name is null)
    and (attachment_path is null) = (attachment_size is null)
  ),
  constraint messages_attachment_size check (attachment_size is null or attachment_size between 1 and 10485760),
  -- The file always sits in its own conversation's folder, named by a random id, and is a PDF.
  constraint messages_attachment_path check (
    attachment_path is null
    or attachment_path ~ ('^' || conversation_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$')
  )
);

create index messages_conversation_idx on messages (conversation_id, created_at);
-- A stored file belongs to exactly one message.
create unique index messages_attachment_path_key on messages (attachment_path) where attachment_path is not null;

-- ------------------------------------------------------------
-- Helpers (server / policy use only)
-- ------------------------------------------------------------

-- Stage 2 gate, in SQL: adults ('not_required') and guardian-approved children ('granted').
create or replace function age_cleared(p_profile uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select consent_status in ('not_required', 'granted') from age_records where profile_id = p_profile), false);
$$;

-- May the CALLER read this conversation? Only if they are one of its two people AND both people
-- are (still) age-cleared — so if a child's guardian withdraws approval, neither side can read the
-- thread any more. For anyone who is not in the conversation the answer is always false, so this
-- reveals nothing about other people or conversations. Used by the read policies below.
create or replace function caller_can_read_conversation(p_conversation uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from conversations c
    where c.id = p_conversation
      and auth.uid() in (c.student_id, c.teacher_id)
      and age_cleared(c.student_id)
      and age_cleared(c.teacher_id)
  );
$$;

-- Does this student have an ACTIVE subscription with this teacher — optionally to one specific
-- activity? The subscription's teacher must be the activity's own teacher, so a row that names
-- the wrong teacher never counts. Active = status 'active' and not past its period end; an empty
-- end date (free, one-time and per-lesson billing) stays active until the subscription is cancelled.
create or replace function messaging_active_subscription(p_student uuid, p_teacher uuid, p_activity uuid default null)
returns boolean
language sql stable security definer set search_path = public as $$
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

-- Is there a live student–teacher relationship? The teacher must be approved, and the student
-- must have an active subscription to one of that teacher's activities. (A published lesson is
-- not a relationship: any signed-in student can open those.)
create or replace function messaging_relationship(p_student uuid, p_teacher uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from teacher_profiles tp where tp.profile_id = p_teacher and tp.approved)
     and messaging_active_subscription(p_student, p_teacher);
$$;

-- Is this person under 18 on the Kenyan (Africa/Nairobi) calendar date of p_at? Same rule as
-- lib/age.ts ageInYears(): the 18th birthday counts once today's (month, day) reaches the birth
-- (month, day), so someone born on 29 February turns 18 on 1 March in a non-leap year. Worked out
-- from the stored date of birth at the moment of every check — never from consent_status, which
-- stays 'granted' after 18. No age record counts as under 18 (fails closed).
create or replace function messaging_is_minor(p_profile uuid, p_at timestamptz default now())
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select ar.date_of_birth > ((p_at at time zone 'Africa/Nairobi')::date - interval '18 years')::date
    from age_records ar
    where ar.profile_id = p_profile
  ), true);
$$;

-- Gets or creates the one conversation for a pair. Internal: every public entry point below
-- decides WHY the two may talk before calling this. Not callable by anyone else.
create or replace function _open_conversation(p_student uuid, p_teacher uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if not exists (select 1 from profiles where id = p_student and role = 'student')
     or not exists (select 1 from profiles where id = p_teacher and role = 'teacher')
     or not exists (select 1 from teacher_profiles where profile_id = p_teacher and approved) then
    raise exception 'messaging:not_allowed';
  end if;
  if not (age_cleared(p_student) and age_cleared(p_teacher)) then
    raise exception 'messaging:not_cleared';
  end if;

  insert into conversations (student_id, teacher_id) values (p_student, p_teacher)
  on conflict (student_id, teacher_id) do nothing;

  select id into v_id from conversations where student_id = p_student and teacher_id = p_teacher;
  return v_id;
end;
$$;

-- ------------------------------------------------------------
-- Starting a conversation (two, and only two, ways)
-- ------------------------------------------------------------

-- Student, from an activity page: the activity must be published, and the student must have an
-- active subscription to exactly this activity, with exactly this activity's teacher. The teacher
-- is taken from the activity itself, never from the caller.
create or replace function start_conversation_from_activity(p_student uuid, p_activity uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_teacher uuid;
begin
  select a.teacher_id into v_teacher from activities a where a.id = p_activity and a.status = 'published';
  if v_teacher is null or not messaging_active_subscription(p_student, v_teacher, p_activity) then
    raise exception 'messaging:not_allowed';
  end if;
  return _open_conversation(p_student, v_teacher);
end;
$$;

-- Teacher, with one of their own active subscribers — and only if that student is 18 or over
-- right now. A teacher never starts a conversation with an under-18 student (the student may
-- start one; see messaging_can_send() for when the teacher may then write).
create or replace function start_conversation_as_teacher(p_teacher uuid, p_student uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
begin
  if not messaging_active_subscription(p_student, p_teacher) then
    raise exception 'messaging:not_allowed';
  end if;
  if messaging_is_minor(p_student) then
    raise exception 'messaging:minor_student';
  end if;
  return _open_conversation(p_student, p_teacher);
end;
$$;

-- The students a teacher may start a conversation with right now: approved (age-cleared) students
-- aged 18 or over with an active subscription to one of this approved teacher's activities. Used
-- for the teacher's "start a conversation" list, so the list and start_conversation_as_teacher()
-- apply the same rule. Returns ids only — never an age or a date of birth.
create or replace function messaging_teacher_startable_students(p_teacher uuid)
returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct s.student_id
  from subscriptions s
  join profiles p on p.id = s.student_id and p.role = 'student'
  where s.teacher_id = p_teacher
    and exists (select 1 from teacher_profiles tp where tp.profile_id = p_teacher and tp.approved)
    and age_cleared(p_teacher)
    and messaging_active_subscription(s.student_id, p_teacher)
    and age_cleared(s.student_id)
    and not messaging_is_minor(s.student_id);
$$;

-- ------------------------------------------------------------
-- Sending
-- ------------------------------------------------------------

-- 'ok', or why not: not_found (no such conversation, or the person isn't in it), not_cleared
-- (an account isn't approved), closed (the relationship no longer exists, so the thread is
-- read-only), awaiting_student (the student is under 18 and hasn't written yet, so the teacher
-- has to wait for the student's first message).
create or replace function messaging_can_send(p_user uuid, p_conversation uuid)
returns text
language plpgsql stable security definer set search_path = public as $$
declare
  c conversations%rowtype;
begin
  select * into c from conversations where id = p_conversation;
  if not found or p_user is null or p_user not in (c.student_id, c.teacher_id) then
    return 'not_found';
  end if;
  if not (age_cleared(c.student_id) and age_cleared(c.teacher_id)) then
    return 'not_cleared';
  end if;
  if not messaging_relationship(c.student_id, c.teacher_id) then
    return 'closed';
  end if;
  if p_user = c.teacher_id
     and messaging_is_minor(c.student_id)
     and not exists (select 1 from messages m where m.conversation_id = c.id and m.sender_id = c.student_id) then
    return 'awaiting_student';
  end if;
  return 'ok';
end;
$$;

create or replace function send_message(
  p_sender uuid,
  p_conversation uuid,
  p_body text,
  p_kind text,
  p_attachment_path text,
  p_attachment_name text,
  p_attachment_size bigint
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  c conversations%rowtype;
  v_status text;
  v_body text := regexp_replace(coalesce(p_body, ''), '^[\s\u00a0\u200b\u3000]+|[\s\u00a0\u200b\u3000]+$', '', 'g');
  v_id uuid;
begin
  -- Lock the conversation so two messages sent at once are ordered.
  select * into c from conversations where id = p_conversation for update;

  v_status := messaging_can_send(p_sender, p_conversation);
  if v_status <> 'ok' then
    raise exception 'messaging:%', v_status;
  end if;

  if p_kind is null or p_kind not in ('message', 'homework', 'submission')
     or (p_kind = 'homework' and p_sender <> c.teacher_id)
     or (p_kind = 'submission' and p_sender <> c.student_id) then
    raise exception 'messaging:bad_request';
  end if;

  if char_length(v_body) > 2000 then
    raise exception 'messaging:too_long';
  end if;

  if p_attachment_path is null then
    if p_attachment_name is not null or p_attachment_size is not null then
      raise exception 'messaging:bad_attachment';
    end if;
    if v_body = '' then
      raise exception 'messaging:empty';
    end if;
  else
    if p_attachment_name is null or p_attachment_size is null
       or p_attachment_size < 1 or p_attachment_size > 10485760
       or p_attachment_path !~ ('^' || c.id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$') then
      raise exception 'messaging:bad_attachment';
    end if;
  end if;

  begin
    insert into messages (conversation_id, sender_id, kind, body, attachment_path, attachment_name, attachment_size)
    values (c.id, p_sender, p_kind, v_body, p_attachment_path, p_attachment_name, p_attachment_size)
    returning id into v_id;
  exception when unique_violation then
    -- that file is already attached to another message
    raise exception 'messaging:bad_attachment';
  end;

  update conversations set last_message_at = now() where id = c.id;
  return v_id;
end;
$$;

-- ------------------------------------------------------------
-- Account deletion support
-- ------------------------------------------------------------

-- Is this stored file already attached to a message? The server asks before discarding a file that
-- failed to send, so a failed send can never delete a file another message is using.
create or replace function attachment_in_use(p_path text)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from messages where attachment_path = p_path);
$$;

-- Every conversation a person is in, so the server can remove the files in each conversation's
-- folder (including any uploaded but never sent) before the rows go.
create or replace function messaging_conversation_ids(p_user uuid)
returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from conversations where student_id = p_user or teacher_id = p_user;
$$;

-- Removes every conversation the person is in — and with it every message — for BOTH people.
create or replace function delete_user_messages(p_user uuid)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_count int;
begin
  delete from conversations where student_id = p_user or teacher_id = p_user;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ------------------------------------------------------------
-- Row level security: read only, participants only, no admin access
-- ------------------------------------------------------------

alter table conversations enable row level security;
alter table messages enable row level security;

create policy "conversations_read_participants" on conversations for select
  using (caller_can_read_conversation(id));

create policy "messages_read_participants" on messages for select
  using (caller_can_read_conversation(conversation_id));

-- (No insert/update/delete policies on purpose: see the security model above.)

-- Supabase grants new tables to the API roles by default. Reads only, and only signed-in users.
revoke all on conversations, messages from anon, authenticated;
grant select on conversations, messages to authenticated;

-- Supabase also grants EXECUTE on new functions to anon/authenticated. Everything here is for the
-- server (service role) only, except the read-policy helper, which only ever answers about the caller's own conversations.
revoke all on function age_cleared(uuid) from public, anon, authenticated;
revoke all on function messaging_active_subscription(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function messaging_relationship(uuid, uuid) from public, anon, authenticated;
revoke all on function messaging_is_minor(uuid, timestamptz) from public, anon, authenticated;
revoke all on function _open_conversation(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function start_conversation_from_activity(uuid, uuid) from public, anon, authenticated;
revoke all on function start_conversation_as_teacher(uuid, uuid) from public, anon, authenticated;
revoke all on function messaging_teacher_startable_students(uuid) from public, anon, authenticated;
revoke all on function messaging_can_send(uuid, uuid) from public, anon, authenticated;
revoke all on function send_message(uuid, uuid, text, text, text, text, bigint) from public, anon, authenticated;
revoke all on function attachment_in_use(text) from public, anon, authenticated;
revoke all on function messaging_conversation_ids(uuid) from public, anon, authenticated;
revoke all on function delete_user_messages(uuid) from public, anon, authenticated;
revoke all on function caller_can_read_conversation(uuid) from public;

grant execute on function age_cleared(uuid) to service_role;
grant execute on function messaging_active_subscription(uuid, uuid, uuid) to service_role;
grant execute on function messaging_relationship(uuid, uuid) to service_role;
grant execute on function messaging_is_minor(uuid, timestamptz) to service_role;
grant execute on function start_conversation_from_activity(uuid, uuid) to service_role;
grant execute on function start_conversation_as_teacher(uuid, uuid) to service_role;
grant execute on function messaging_teacher_startable_students(uuid) to service_role;
grant execute on function messaging_can_send(uuid, uuid) to service_role;
grant execute on function send_message(uuid, uuid, text, text, text, text, bigint) to service_role;
grant execute on function attachment_in_use(text) to service_role;
grant execute on function messaging_conversation_ids(uuid) to service_role;
grant execute on function delete_user_messages(uuid) to service_role;
grant execute on function caller_can_read_conversation(uuid) to anon, authenticated, service_role;

-- ------------------------------------------------------------
-- Storage: a private bucket that the browser cannot touch
-- ------------------------------------------------------------

-- 10 MB and PDF only, enforced by Supabase Storage itself. There are deliberately NO policies on
-- storage.objects for this bucket: with row level security on and no policy, the anon and
-- authenticated roles can neither read, list, upload nor delete anything in it. Uploads use
-- one-time signed links that only the server can create; downloads are short-lived signed links
-- created by the server after it has checked that the caller is in the conversation.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-attachments', 'message-attachments', false, 10485760, array['application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ############################################################################
-- ## migrations/0012_lock_down_teacher_profiles.sql
-- ############################################################################

-- Modern Talent Hub — lock down teacher_profiles (security fix).
-- Run after 0010_age_and_guardian_consent.sql. Safe to run more than once.
--
-- Two holes in 0001_init.sql, both confirmed on the production database:
--
--   1. "teacher_profile_public_read" (SELECT, role public, using true). Anyone holding the public API key —
--      signed in or not — could read every teacher's wallet_balance, mpesa_number, bank_name, bank_account
--      and payout_method. The comment in 0001 says these columns are "only ever selected server-side", but
--      nothing enforced that.
--
--   2. "teacher_profile_owner" (ALL, no column limits). A teacher could update their OWN row from a browser,
--      including `approved` (skipping admin approval) and `wallet_balance` (forging a balance that the
--      withdrawal check then trusts), and could delete and re-insert their own row with those values.
--      0004 closed the same kind of hole for profiles.role; 0002 closed it for teacher_profiles.activated.
--
-- What legitimately uses this table (checked in the code, so nothing here breaks it):
--   * a teacher READS their own row (dashboard, wallet, activation status)
--   * an admin READS all rows and changes `approved` from their signed-in session (Admin → Teachers)
--   * the SERVER (service role) changes `activated`, credits/debits the wallet through the existing payment
--     and payout triggers, and cleans the row up on account deletion
--   * the signup trigger (handle_new_user) creates the row
--   * no page reads any OTHER person's teacher_profiles row
--
-- After this migration:
--   * a person can read only their own row; admins can read all; the public can read nothing
--   * a teacher can still update their own non-privileged fields (bio, specialty, payout details)
--   * `approved` can be changed only by an administrator
--   * `wallet_balance` can be changed only by the server / SQL — not by any browser session, admins included
--   * nobody can insert or delete a teacher_profiles row from a browser
-- Nothing else is touched.

-- ------------------------------------------------------------
-- Row level security
-- ------------------------------------------------------------

drop policy if exists "teacher_profile_public_read" on teacher_profiles;
drop policy if exists "teacher_profile_owner" on teacher_profiles;
drop policy if exists "teacher_profile_read_own_or_admin" on teacher_profiles;
drop policy if exists "teacher_profile_update_own_or_admin" on teacher_profiles;

create policy "teacher_profile_read_own_or_admin" on teacher_profiles for select
  using (profile_id = auth.uid() or is_admin());

create policy "teacher_profile_update_own_or_admin" on teacher_profiles for update
  using (profile_id = auth.uid() or is_admin())
  with check (profile_id = auth.uid() or is_admin());

-- (No insert or delete policy on purpose: the row is created by the signup trigger and is removed together
-- with the account. Both run as the database owner / service role, which row level security does not apply to.)

-- Supabase grants new tables to the API roles by default. The public key (anon) gets nothing at all, and
-- signed-in users can no longer insert, delete or truncate.
revoke all on teacher_profiles from anon;
revoke insert, delete, truncate on teacher_profiles from authenticated;

-- ------------------------------------------------------------
-- Guard the columns that carry money or trust
-- ------------------------------------------------------------

-- Same idea as guard_teacher_activation_columns (0002) and guard_profile_role (0004). It only restricts calls
-- that come through the API with a user's or visitor's key: the service role, the SQL Editor and the
-- database's own triggers (where auth.role() is 'service_role' or null) are unaffected.
create or replace function guard_teacher_privileged_columns()
returns trigger language plpgsql as $$
begin
  if auth.role() in ('anon', 'authenticated') then
    if new.profile_id is distinct from old.profile_id then
      raise exception 'A teacher record cannot be reassigned.';
    end if;
    if new.wallet_balance is distinct from old.wallet_balance then
      raise exception 'A wallet balance can only be changed by the payment system.';
    end if;
    if new.approved is distinct from old.approved and not is_admin() then
      raise exception 'Teacher approval can only be changed by an administrator.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_teacher_privileged on teacher_profiles;
create trigger trg_guard_teacher_privileged
  before update on teacher_profiles
  for each row execute function guard_teacher_privileged_columns();

-- ############################################################################
-- ## migrations/0013_payment_state_machine_and_ledger.sql
-- ############################################################################

-- Modern Talent Hub — M-Pesa payment accounting foundation (Phase 1).
-- Run after 0010_age_and_guardian_consent.sql, and after 0012_lock_down_teacher_profiles.sql BEFORE payments
-- are ever switched on (0012 is what stops a browser from touching teacher wallets; this migration does not
-- depend on it to apply, but the payment system must not go live without it). Run this file ONCE.
--
-- What this adds — the DATABASE side only. No application code changes with it (see "Not in this migration").
--
--   1. A payment STATE MACHINE on payment_transactions, enforced in the database:
--        pending -> completed | failed | cancelled | expired | review
--        expired -> completed            (a late, verified success)
--      Nothing else. A completed payment is IMMUTABLE and can never become failed (or anything else) again.
--      A payment can only be completed with a verified result: result_code = 0, a stated way of confirming it
--      (callback or STK query) and — for a callback — the receipt number and a callback amount that equals the
--      amount we asked for. The amount and the parties of a payment can never change after it is created.
--   2. AUDIT COLUMNS on payment_transactions: expected amount, merchant request id, payer phone, result code and
--      description, callback amount and phone, paid_at, how it was confirmed, query bookkeeping, the split that
--      was applied, when it was credited, and review flags.
--   3. UNIQUENESS: checkout request id (already), receipt number, merchant request id, and only one pending
--      payment per subscription.
--   4. THE SPLIT, in one place: 70% coach / 30% platform, calculated from the expected amount in the database
--      (never from the callback, never from the browser). The two shares always add up to the amount exactly.
--   5. A PLATFORM (admin) WALLET, and an APPEND-ONLY WALLET LEDGER. When a payment completes, in ONE atomic
--      step: the coach wallet and the platform wallet are both credited and both ledger entries are written.
--      A unique key on the ledger makes a second credit for the same payment impossible.
--   6. An append-only mpesa_callbacks table, ready for callback auditing (nothing writes to it yet).
--   7. payment_transactions.subscription_id no longer CASCADES on delete: payment history cannot vanish.
--   8. A whole-shilling price rule on activities (added NOT VALID, so existing rows are checked separately).
--
-- What is deliberately UNCHANGED: the coach wallet (teacher_profiles.wallet_balance) and the whole withdrawal
-- system, the existing subscription-activation logic (copied verbatim into the new completion function), the
-- 0012 protections, Stage 2, and every browser write restriction (payment tables have no client write policies;
-- privileges are revoked as well).
--
-- Not in this migration (Phase 2): Buy Goods / Till changes, STK Query, reconciliation, the callback route, UI,
-- admin pages, withdrawal ledger entries (the ledger is shaped for them), and hiding payer phone numbers from
-- teachers (see the note on payment_transactions.phone below).
--
-- IMPORTANT compatibility note: completing a payment now REQUIRES the verified fields above. The current
-- callback route (which only sets status and receipt) will therefore be REFUSED by the database — that is
-- intended (fail closed) and is why Phase 2 rewrites the route. Payments are switched off in the meantime.

-- ------------------------------------------------------------
-- 0. Safety pre-check: refuse to run over data this migration cannot vouch for
-- ------------------------------------------------------------

do $$
begin
  if exists (select 1 from payment_transactions where status = 'completed') then
    raise exception '0013 refused: completed payments already exist. They need a ledger backfill first.';
  end if;
  if exists (select 1 from payment_transactions where amount <> trunc(amount) or amount < 1) then
    raise exception '0013 refused: existing payments have a fractional or zero amount. Review them first.';
  end if;
end $$;

-- ------------------------------------------------------------
-- 1. The split — one function, one place
-- ------------------------------------------------------------

-- The coach's share, in whole percent. The platform receives the rest. Changing the split means changing this
-- function in a migration; it can never be changed from the app or a browser.
create or replace function payment_split_teacher_pct()
returns int
language sql immutable as $$ select 70 $$;

-- ------------------------------------------------------------
-- 2. payment_transactions: audit columns
-- ------------------------------------------------------------

alter table payment_transactions
  add column expected_amount integer,                 -- whole KES we asked Daraja to collect (snapshot)
  add column merchant_request_id text,                -- Daraja MerchantRequestID, verified on callback
  add column phone text,                              -- payer's number (2547… / 2541…)
  add column result_code integer,                     -- Daraja ResultCode (0 = success)
  add column result_desc text,
  add column callback_amount numeric(10,2),           -- Amount the callback reported
  add column callback_phone text,                     -- PhoneNumber the callback reported (may be masked)
  add column paid_at timestamptz,                     -- TransactionDate from Daraja
  add column confirmed_via text,                      -- 'callback' or 'query'
  add column callback_received_at timestamptz,
  add column last_queried_at timestamptz,
  add column query_attempts integer not null default 0,
  add column teacher_pct smallint,                    -- the split that was actually applied
  add column platform_pct smallint,
  add column credited_at timestamptz,                 -- when both wallets were credited
  add column needs_review boolean not null default false,
  add column phone_mismatch boolean not null default false;

-- NOTE (privacy, Phase 2): the existing read policy lets the coach read their payments' rows, and the app
-- selects "*" in three places, so `phone` / `callback_phone` would be readable by the coach once they are
-- populated. Nothing writes them yet. Phase 2 must restrict them (explicit column lists in those pages plus
-- column-level privileges) in the same release that starts storing them.

-- Existing rows (none in production; the pre-check above guarantees they are whole amounts).
update payment_transactions set expected_amount = amount::int where expected_amount is null;
alter table payment_transactions alter column expected_amount set not null;

-- Status set: adds cancelled, expired, review.
alter table payment_transactions drop constraint payment_transactions_status_check;
alter table payment_transactions add constraint payment_transactions_status_check
  check (status in ('pending', 'completed', 'failed', 'cancelled', 'expired', 'review'));

alter table payment_transactions
  -- What we ask Daraja for is a whole number of shillings, and always equals the recorded price.
  add constraint payment_transactions_expected_amount_valid check (expected_amount between 1 and 250000),
  add constraint payment_transactions_expected_amount_matches check (expected_amount = amount),
  add constraint payment_transactions_confirmed_via_valid check (confirmed_via is null or confirmed_via in ('callback', 'query')),
  add constraint payment_transactions_query_attempts_valid check (query_attempts >= 0),
  add constraint payment_transactions_split_valid check (
    (teacher_pct is null and platform_pct is null)
    or (teacher_pct between 0 and 100 and platform_pct between 0 and 100 and teacher_pct + platform_pct = 100)
  ),
  add constraint payment_transactions_phone_valid check (phone is null or phone ~ '^254[17][0-9]{8}$' or phone = 'removed'),
  -- A completed payment always carries its full verification and accounting.
  add constraint payment_transactions_completed_complete check (
    status <> 'completed' or (
      result_code = 0 and confirmed_via is not null
      and teacher_pct is not null and platform_pct is not null
      and teacher_share is not null and platform_share is not null
      and credited_at is not null and completed_at is not null and paid_at is not null
      and not needs_review
    )
  ),
  -- Nothing is credited before completion.
  add constraint payment_transactions_credit_only_when_completed check (status = 'completed' or credited_at is null),
  -- (The share columns default to 0 until completion, so this applies to completed payments only.)
  add constraint payment_transactions_shares_sum check (
    status <> 'completed' or teacher_share + platform_share = expected_amount
  );

-- ------------------------------------------------------------
-- 3. Uniqueness
-- ------------------------------------------------------------

-- (Already in 0001: payment_transactions_checkout_request_id_key — one row per Daraja request.)

-- One M-Pesa receipt can back only one payment.
create unique index payment_transactions_provider_reference_key
  on payment_transactions (provider_reference)
  where provider_reference is not null and provider_reference <> '';

create unique index payment_transactions_merchant_request_id_key
  on payment_transactions (merchant_request_id)
  where merchant_request_id is not null;

-- At most one payment prompt in flight per subscription (a double click or second tab cannot start another).
create unique index payment_transactions_one_pending_per_subscription
  on payment_transactions (subscription_id)
  where status = 'pending';

-- ------------------------------------------------------------
-- 4. Payment history can no longer disappear
-- ------------------------------------------------------------

-- Was ON DELETE CASCADE: deleting a subscription (or the activity/person behind it) silently deleted the payments.
-- WARNING for Phase 2: deleting an activity that has paid subscriptions is now refused by the database; the app
-- should show a clear message instead of the raw error.
alter table payment_transactions drop constraint payment_transactions_subscription_id_fkey;
alter table payment_transactions add constraint payment_transactions_subscription_id_fkey
  foreign key (subscription_id) references subscriptions(id) on delete restrict;

-- ------------------------------------------------------------
-- 5. Whole-shilling prices (M-Pesa collects whole shillings)
-- ------------------------------------------------------------

-- NOT VALID: existing rows are not rejected; every NEW or UPDATED row must satisfy it. Validate separately with
--   alter table activities validate constraint activities_price_whole_kes;
alter table activities add constraint activities_price_whole_kes check (price = trunc(price)) not valid;

-- ------------------------------------------------------------
-- 6. Wallets and ledger
-- ------------------------------------------------------------

-- The coach wallet stays teacher_profiles.wallet_balance (unchanged). This is the platform (admin) wallet: exactly
-- one row, ever.
create table platform_wallet (
  id boolean primary key default true check (id),
  balance numeric(14,2) not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);
insert into platform_wallet (id) values (true);

create trigger trg_platform_wallet_updated_at
  before update on platform_wallet
  for each row execute function set_updated_at();

-- Append-only record of every credit and debit, for BOTH kinds of wallet. Only the completion function below
-- (and, later, the withdrawal triggers) can insert; nobody can update, delete or truncate.
create table wallet_ledger (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  account_type text not null check (account_type in ('teacher', 'platform')),
  teacher_id uuid references profiles(id) on delete restrict,
  entry_type text not null check (entry_type in ('payment_credit', 'withdrawal_debit', 'withdrawal_reversal')),
  amount numeric(12,2) not null check (amount <> 0),          -- signed: credits positive, debits negative
  balance_after numeric(14,2) not null check (balance_after >= 0),
  payment_transaction_id uuid references payment_transactions(id) on delete restrict,
  withdrawal_request_id uuid references withdrawal_requests(id) on delete restrict,
  constraint wallet_ledger_owner check ((account_type = 'teacher') = (teacher_id is not null)),
  constraint wallet_ledger_one_source check (((payment_transaction_id is not null)::int + (withdrawal_request_id is not null)::int) = 1),
  constraint wallet_ledger_entry_matches_source check (
    (entry_type = 'payment_credit' and payment_transaction_id is not null and amount > 0)
    or (entry_type = 'withdrawal_debit' and withdrawal_request_id is not null and account_type = 'teacher' and amount < 0)
    or (entry_type = 'withdrawal_reversal' and withdrawal_request_id is not null and account_type = 'teacher' and amount > 0)
  )
);

-- THE idempotency guarantee: one credit per payment per wallet. A second attempt raises, which rolls back the
-- whole completion (status change and both balances included).
create unique index wallet_ledger_payment_credit_key
  on wallet_ledger (payment_transaction_id, account_type)
  where entry_type = 'payment_credit';

-- (For the future withdrawal entries: one debit and one reversal per withdrawal.)
create unique index wallet_ledger_withdrawal_key
  on wallet_ledger (withdrawal_request_id, entry_type)
  where withdrawal_request_id is not null;

create index wallet_ledger_teacher_idx on wallet_ledger (teacher_id, created_at desc) where teacher_id is not null;

-- Append-only, enforced twice: privileges (below) and these triggers (which also stop the database owner).
create or replace function reject_append_only_change()
returns trigger language plpgsql set search_path = public as $$
begin
  raise exception '% is append-only: rows cannot be changed or removed.', tg_table_name;
end;
$$;

create trigger trg_wallet_ledger_append_only
  before update or delete on wallet_ledger
  for each row execute function reject_append_only_change();
create trigger trg_wallet_ledger_no_truncate
  before truncate on wallet_ledger
  for each statement execute function reject_append_only_change();

-- The platform wallet can never be removed, and no browser session can change its balance (same idea as 0012).
create or replace function guard_platform_wallet()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' or tg_op = 'TRUNCATE' then
    raise exception 'The platform wallet cannot be removed.';
  end if;
  if auth.role() in ('anon', 'authenticated') then
    raise exception 'The platform wallet can only be changed by the payment system.';
  end if;
  return new;
end;
$$;

create trigger trg_platform_wallet_guard
  before update or delete on platform_wallet
  for each row execute function guard_platform_wallet();
create trigger trg_platform_wallet_no_truncate
  before truncate on platform_wallet
  for each statement execute function guard_platform_wallet();

-- Append-only audit of every M-Pesa callback. Nothing writes to it yet (Phase 2 wires the callback route to it).
-- Contains phone data (as delivered by Safaricom): needs a retention decision before it is populated.
-- Being append-only, a callback's story is a series of rows: 'received' first, then one outcome row that points
-- back at it through parent_id.
create table mpesa_callbacks (
  id bigint generated always as identity primary key,
  received_at timestamptz not null default now(),
  parent_id bigint references mpesa_callbacks(id) on delete restrict,
  outcome text not null check (outcome in (
    'received', 'credited', 'duplicate', 'failed_recorded', 'amount_mismatch', 'merchant_mismatch',
    'unmatched', 'query_unavailable', 'rejected'
  )),
  outcome_detail text,
  checkout_request_id text,
  merchant_request_id text,
  result_code integer,
  payload jsonb not null,
  payment_transaction_id uuid references payment_transactions(id) on delete restrict
);

create index mpesa_callbacks_checkout_idx on mpesa_callbacks (checkout_request_id);
create index mpesa_callbacks_received_idx on mpesa_callbacks (received_at desc);

create trigger trg_mpesa_callbacks_append_only
  before update or delete on mpesa_callbacks
  for each row execute function reject_append_only_change();
create trigger trg_mpesa_callbacks_no_truncate
  before truncate on mpesa_callbacks
  for each statement execute function reject_append_only_change();

-- ------------------------------------------------------------
-- 7. The payment state machine
-- ------------------------------------------------------------

-- Fires BEFORE the completion function below (triggers on one event run in name order: "trg_payment_…" sorts
-- before "trg_transaction_…"), so an illegal change is refused before any wallet is touched.
create or replace function payment_state_machine()
returns trigger language plpgsql set search_path = public as $$
begin
  -- Who paid whom, for what, and how much, is fixed at creation — in every status.
  if new.student_id is distinct from old.student_id
     or new.teacher_id is distinct from old.teacher_id
     or new.subscription_id is distinct from old.subscription_id
     or new.amount is distinct from old.amount
     or new.expected_amount is distinct from old.expected_amount
     or new.currency is distinct from old.currency
     or new.provider is distinct from old.provider
     or new.created_at is distinct from old.created_at then
    raise exception 'A payment''s amount and parties cannot be changed after it is created.';
  end if;

  -- A completed payment is final. Re-sending the very same values is a harmless no-op (a replayed callback);
  -- anything that would change it is refused.
  if old.status = 'completed' then
    if new is distinct from old then
      raise exception 'A completed payment is immutable and cannot be changed (attempted: % -> %).', old.status, new.status;
    end if;
    return new;
  end if;

  -- Failed and cancelled are final too. (expired and review may still gain bookkeeping, below.)
  if old.status in ('failed', 'cancelled') then
    if new is distinct from old then
      raise exception 'A % payment is final and cannot be changed.', old.status;
    end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    if not (
      old.status = 'pending' and new.status in ('completed', 'failed', 'cancelled', 'expired', 'review')
      or old.status = 'expired' and new.status = 'completed'
    ) then
      raise exception 'Illegal payment status change: % -> %.', old.status, new.status;
    end if;
  elsif old.status = 'review' then
    -- A payment under review is frozen for everyone except a future, explicit resolution step.
    if new is distinct from old then
      raise exception 'A payment under review cannot be changed.';
    end if;
    return new;
  end if;

  if new.status = 'review' then
    new.needs_review := true;
  end if;

  -- Completing requires a VERIFIED success.
  if new.status = 'completed' then
    if new.result_code is distinct from 0 then
      raise exception 'A payment can only be completed with Daraja result code 0.';
    end if;
    if new.confirmed_via is null then
      raise exception 'A payment can only be completed once it is confirmed (callback or query).';
    end if;
    if new.needs_review then
      raise exception 'A payment flagged for review cannot be completed.';
    end if;
    if new.confirmed_via = 'callback' then
      if new.provider_reference is null or new.provider_reference = '' then
        raise exception 'A callback-confirmed payment needs its M-Pesa receipt number.';
      end if;
      if new.callback_amount is distinct from new.expected_amount::numeric then
        raise exception 'Payment amount mismatch: the callback reported % but % was expected.', new.callback_amount, new.expected_amount;
      end if;
    end if;
  end if;

  return new;
end;
$$;

create trigger trg_payment_state_machine
  before update on payment_transactions
  for each row execute function payment_state_machine();

-- Every new payment starts pending with no result, and expected_amount defaults to the recorded price (so the
-- current initiation code keeps working). A fractional or zero price is rejected by the CHECK constraints above.
create or replace function payment_before_insert()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status is distinct from 'pending' then
    raise exception 'A payment must be created as pending.';
  end if;
  if new.expected_amount is null then
    new.expected_amount := round(new.amount)::int;
  end if;
  return new;
end;
$$;

create trigger trg_payment_before_insert
  before insert on payment_transactions
  for each row execute function payment_before_insert();

-- Completed payments cannot be deleted.
create or replace function payment_no_delete_completed()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.status = 'completed' or old.status = 'review' then
    raise exception 'A % payment cannot be deleted.', old.status;
  end if;
  return old;
end;
$$;

create trigger trg_payment_no_delete_completed
  before delete on payment_transactions
  for each row execute function payment_no_delete_completed();

-- ------------------------------------------------------------
-- 8. Crediting: replaces handle_transaction_completed (same name, same trigger)
-- ------------------------------------------------------------

-- Same trigger as before (trg_transaction_completed, BEFORE UPDATE), now: 70/30 from the EXPECTED amount, both
-- wallets and both ledger rows in one atomic step, and the existing subscription activation kept exactly as it was.
-- It runs with the database owner's rights, but the 0012 guard on teacher_profiles still looks at WHO CALLED (the
-- server key), so a browser session still cannot trigger a credit: it cannot complete a payment at all.
create or replace function handle_transaction_completed()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_teacher_pct int := payment_split_teacher_pct();
  v_platform_pct int := 100 - payment_split_teacher_pct();
  v_teacher_balance numeric;
  v_platform_balance numeric;
begin
  if new.status = 'completed' and (old.status is distinct from 'completed') then
    new.teacher_pct := v_teacher_pct;
    new.platform_pct := v_platform_pct;
    new.teacher_share := round(new.expected_amount * v_teacher_pct / 100.0, 2);
    new.platform_share := new.expected_amount - new.teacher_share;     -- the remainder, so the two are exact
    if new.teacher_share + new.platform_share <> new.expected_amount then
      raise exception 'Split error: % + % is not %.', new.teacher_share, new.platform_share, new.expected_amount;
    end if;
    new.completed_at := now();
    new.credited_at := now();
    new.paid_at := coalesce(new.paid_at, now());

    -- Coach wallet (unchanged column) and its ledger entry.
    update teacher_profiles
      set wallet_balance = wallet_balance + new.teacher_share
      where profile_id = new.teacher_id
      returning wallet_balance into v_teacher_balance;
    if not found then
      raise exception 'The coach''s wallet was not found, so payment % cannot be credited.', new.id;
    end if;
    insert into wallet_ledger (account_type, teacher_id, entry_type, amount, balance_after, payment_transaction_id)
    values ('teacher', new.teacher_id, 'payment_credit', new.teacher_share, v_teacher_balance, new.id);

    -- Platform wallet and its ledger entry.
    update platform_wallet set balance = balance + new.platform_share
      where id returning balance into v_platform_balance;
    if not found then
      raise exception 'The platform wallet was not found, so payment % cannot be credited.', new.id;
    end if;
    insert into wallet_ledger (account_type, teacher_id, entry_type, amount, balance_after, payment_transaction_id)
    values ('platform', null, 'payment_credit', new.platform_share, v_platform_balance, new.id);

    -- Existing subscription activation — unchanged from 0001.
    update subscriptions
      set status = 'active',
          current_period_end = case
            when (select billing from activities where id = subscriptions.activity_id) = 'month' then now() + interval '30 days'
            when (select billing from activities where id = subscriptions.activity_id) = 'week' then now() + interval '7 days'
            when (select billing from activities where id = subscriptions.activity_id) = 'day' then now() + interval '1 day'
            else null
          end
      where id = new.subscription_id;
  end if;
  return new;
end;
$$;

-- (trg_transaction_completed already exists from 0001 and now runs the function above.)

-- ------------------------------------------------------------
-- 9. Row level security, privileges and grants
-- ------------------------------------------------------------

alter table platform_wallet enable row level security;
alter table wallet_ledger enable row level security;
alter table mpesa_callbacks enable row level security;

-- The platform wallet and everything about callbacks: administrators only.
create policy "platform_wallet_admin_read" on platform_wallet for select using (is_admin());
create policy "mpesa_callbacks_admin_read" on mpesa_callbacks for select using (is_admin());
-- A coach reads their own ledger entries; administrators read all (including the platform's).
create policy "wallet_ledger_read" on wallet_ledger for select
  using ((account_type = 'teacher' and teacher_id = auth.uid()) or is_admin());

-- Browsers can read what the policies allow and nothing else. (payment_transactions keeps its existing read-only
-- policy; it never had a write policy, and the privileges are now revoked too.)
revoke all on platform_wallet, wallet_ledger, mpesa_callbacks from anon, authenticated;
grant select on platform_wallet, wallet_ledger, mpesa_callbacks to authenticated;
revoke all on payment_transactions from anon;
revoke insert, update, delete, truncate on payment_transactions from authenticated;

-- The server: read everything, write only what it must. Ledger and callback rows can be inserted only by the
-- completion function (ledger) — the server itself cannot forge, change or delete an entry.
revoke all on wallet_ledger from service_role;
grant select on wallet_ledger to service_role;
revoke update, delete, truncate on mpesa_callbacks from service_role;
revoke delete, truncate on platform_wallet from service_role;

-- Supabase also grants EXECUTE on new functions to the API roles. None of these is for browsers.
revoke all on function payment_split_teacher_pct() from public, anon, authenticated;
revoke all on function reject_append_only_change() from public, anon, authenticated;
revoke all on function guard_platform_wallet() from public, anon, authenticated;
revoke all on function payment_state_machine() from public, anon, authenticated;
revoke all on function payment_before_insert() from public, anon, authenticated;
revoke all on function payment_no_delete_completed() from public, anon, authenticated;
grant execute on function payment_split_teacher_pct() to service_role;

-- ############################################################################
-- ## migrations/0015_hide_payer_phone.sql
-- ############################################################################

-- Modern Talent Hub — hide the payer's phone number from browsers (privacy fix for Phase 2A).
-- Run after 0013_payment_state_machine_and_ledger.sql. Safe to run more than once.
-- (Numbered 0015 because 0014 is already used by the separate messaging work.)
--
-- Phase 2A stores the number the STK prompt was sent to in payment_transactions.phone, and the number a
-- callback reports in callback_phone. The existing read policy (transactions_read_own, 0001) lets the COACH
-- read every column of their students' payment rows, so a coach could read the payer's number — often a
-- child's or a parent's. 0013 said this must be closed in the same release that starts storing the numbers,
-- with "explicit column lists in those pages plus column-level privileges". That is exactly what this does.
--
-- After this migration:
--   * No browser session (student, coach or admin) can select phone or callback_phone directly. Every other
--     column stays readable exactly as before, still limited to the rows the existing policy allows.
--   * The paying student, and administrators, can still see a payment's numbers through
--     payment_payer_phone(), which checks who is asking. A coach gets nothing from it.
--   * The server (service role) is unchanged: it still reads and writes both columns for verification and
--     reconciliation. The columns themselves are unchanged and nothing is deleted.
--
-- Fail-closed note: a column added to payment_transactions later is NOT readable by browsers until it is
-- added to the grant below.

revoke select on payment_transactions from authenticated;
grant select (
  id, subscription_id, student_id, teacher_id, amount, currency, provider, provider_reference,
  checkout_request_id, status, teacher_share, platform_share, created_at, completed_at,
  expected_amount, merchant_request_id, result_code, result_desc, callback_amount, paid_at, confirmed_via,
  callback_received_at, last_queried_at, query_attempts, teacher_pct, platform_pct, credited_at,
  needs_review, phone_mismatch
) on payment_transactions to authenticated;

-- The payer's numbers for ONE payment, for the paying student or an administrator only. Anyone else — the
-- coach included — gets no row, exactly as if the payment did not exist.
create or replace function payment_payer_phone(p_transaction uuid)
returns table (phone text, callback_phone text)
language sql stable security definer set search_path = public as $$
  select pt.phone, pt.callback_phone
  from payment_transactions pt
  where pt.id = p_transaction
    and auth.uid() is not null
    and (pt.student_id = auth.uid() or is_admin());
$$;

revoke all on function payment_payer_phone(uuid) from public, anon;
grant execute on function payment_payer_phone(uuid) to authenticated, service_role;

-- ############################################################################
-- ## migrations/0016_coach_b2c_withdrawal.sql
-- ############################################################################

-- Modern Talent Hub — coach withdrawal: atomic reservation + M-Pesa B2C payout.
-- Run after 0015_hide_payer_phone.sql. Run this file ONCE.
--
-- Financial lifecycle for an M-Pesa withdrawal:
--   available wallet -> atomic reservation + withdrawal_debit ledger row -> processing
--   -> B2C -> either: successful (debit stands, no further wallet change)
--                   or failed (exactly one withdrawal_reversal ledger row, balance restored)
--
-- The bank withdrawal method is UNTOUCHED by this migration — it keeps its existing
-- 0001 behavior exactly (manual, admin-reviewed, debited at 'successful', no ledger row).
-- Only method = 'mpesa' gets the new atomic-reservation/B2C/ledger behavior below.
--
-- Why reservation happens at insert time, not at approval time: the previous design
-- (0001) only checked the balance at insert and only ever debited it when an admin later
-- marked the row 'successful' — safe only because a human serialized every payout by
-- reviewing it first. An automated flow that calls B2C immediately has no such human
-- gate, so two withdrawal requests submitted back-to-back could each pass the "amount <=
-- balance" check (neither had debited yet) and both trigger a real payout — a genuine
-- double-spend. The fix: the same atomic, guarded UPDATE the 'successful' trigger already
-- used (`wallet_balance >= amount`, raise if not found) now runs at INSERT time for an
-- mpesa withdrawal, inside the same transaction as the insert itself. Postgres serializes
-- concurrent UPDATEs to the same teacher_profiles row, so a second concurrent request
-- correctly sees the reduced balance and fails cleanly — no separate "one withdrawal in
-- flight" constraint is needed, and a coach keeps the ability to run several withdrawals
-- at once as long as they don't collectively exceed the balance.

-- ------------------------------------------------------------
-- 0. Safety pre-check
-- ------------------------------------------------------------

do $$
begin
  if exists (select 1 from withdrawal_requests where status not in ('pending', 'processing', 'successful', 'failed', 'reversed')) then
    raise exception '0016 refused: an existing withdrawal_requests row has an unrecognised status.';
  end if;
end $$;

-- ------------------------------------------------------------
-- 1. withdrawal_requests: B2C audit columns
-- ------------------------------------------------------------

alter table withdrawal_requests
  add column conversation_id text,               -- Daraja ConversationID (B2C request + result correlate on this)
  add column originator_conversation_id text,     -- Daraja OriginatorConversationID (our own request id, echoed back)
  add column result_code integer,                 -- Daraja ResultCode (0 = success)
  add column result_desc text,
  add column reserved_at timestamptz;             -- when the atomic reservation happened (mpesa only)

create unique index withdrawal_requests_conversation_id_key
  on withdrawal_requests (conversation_id)
  where conversation_id is not null;

create unique index withdrawal_requests_originator_conversation_id_key
  on withdrawal_requests (originator_conversation_id)
  where originator_conversation_id is not null;

-- ------------------------------------------------------------
-- 2. Atomic reservation at insert time (mpesa only)
-- ------------------------------------------------------------

-- Replaces check_withdrawal_amount() (same name — 0001's BEFORE INSERT trigger already
-- points at it, so this upgrades that trigger's behavior without redefining the trigger).
-- bank: unchanged — only validates, does not reserve, leaves status as inserted ('pending').
-- mpesa: looks up the coach's OWN registered number (never trusts new.destination — a
-- client-supplied destination is silently overridden), atomically reserves the amount
-- from the wallet, writes the withdrawal_debit ledger row, and marks the row 'processing'
-- — all inside the same INSERT, so a failure at any step rolls back the whole insert and
-- no withdrawal_requests row is left behind.
create or replace function check_withdrawal_amount()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_mpesa_number text;
  v_balance numeric(12,2);
begin
  if new.method = 'bank' then
    select wallet_balance into v_balance from teacher_profiles where profile_id = new.teacher_id;
    if v_balance is null or new.amount > v_balance then
      raise exception 'Withdrawal amount exceeds available wallet balance';
    end if;
    return new;
  end if;

  -- method = 'mpesa': the payout destination is always the coach's OWN registered
  -- number — never whatever the client sent as `destination`.
  select mpesa_number into v_mpesa_number from teacher_profiles where profile_id = new.teacher_id;
  if v_mpesa_number is null or v_mpesa_number = '' then
    raise exception 'No M-Pesa number is registered for this coach.';
  end if;
  new.destination := v_mpesa_number;

  -- The atomic reservation: same guarded-UPDATE pattern as the existing 'successful'
  -- debit (below), just moved to happen now instead of later. The wallet_ledger row
  -- itself can't be written here — withdrawal_ledger.withdrawal_request_id has a
  -- foreign key to withdrawal_requests(id), and this row doesn't exist yet inside its
  -- own BEFORE INSERT trigger — so trg_withdrawal_reservation_ledger (AFTER INSERT,
  -- below) writes it once the row is real. Between the two, the reservation itself is
  -- already final and atomic: if this UPDATE doesn't find a large enough balance, the
  -- whole INSERT raises and rolls back before any row (or ledger entry) exists.
  update teacher_profiles
    set wallet_balance = wallet_balance - new.amount
    where profile_id = new.teacher_id and wallet_balance >= new.amount;
  if not found then
    raise exception 'Withdrawal amount exceeds available wallet balance';
  end if;

  new.status := 'processing';
  new.reserved_at := now();
  return new;
end;
$$;

-- (trg_check_withdrawal_amount already exists from 0001 and now runs the function above.)

-- Writes the withdrawal_debit ledger row once the withdrawal_requests row genuinely
-- exists (AFTER INSERT). Only for a reservation that actually happened: new.reserved_at
-- being set is exactly the marker check_withdrawal_amount() left behind above.
create or replace function write_withdrawal_reservation_ledger()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_balance numeric(12,2);
begin
  if new.method = 'mpesa' and new.reserved_at is not null then
    select wallet_balance into v_balance from teacher_profiles where profile_id = new.teacher_id;
    insert into wallet_ledger (account_type, teacher_id, entry_type, amount, balance_after, withdrawal_request_id)
    values ('teacher', new.teacher_id, 'withdrawal_debit', -new.amount, v_balance, new.id);
  end if;
  return new;
end;
$$;

create trigger trg_withdrawal_reservation_ledger
  after insert on withdrawal_requests
  for each row execute function write_withdrawal_reservation_ledger();

-- ------------------------------------------------------------
-- 3. The withdrawal state machine (mirrors 0013's payment_state_machine)
-- ------------------------------------------------------------

-- Replaces handle_withdrawal_status_change() (same name — 0001's BEFORE UPDATE trigger
-- already points at it). Enforces legal transitions and makes every terminal state
-- (failed, reversed, and successful except for one further legal move) immutable except
-- for a harmless identical-value replay — exactly what makes a duplicate B2C callback
-- idempotent: the second delivery either changes nothing (accepted as a no-op) or tries
-- to change something (rejected outright). Mirrors exactly how 0013's
-- payment_state_machine() treats its own semi-terminal 'expired' state (fully immutable
-- except for one specific onward transition), applied here to 'successful' -> 'reversed'
-- (an admin claw-back).
create or replace function handle_withdrawal_status_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- failed and reversed are fully terminal. Re-sending the very same values is a
  -- harmless no-op (a replayed callback); anything that would actually change it is
  -- refused.
  if old.status in ('failed', 'reversed') then
    if new is distinct from old then
      raise exception 'A % withdrawal is final and cannot be changed (attempted: % -> %).', old.status, old.status, new.status;
    end if;
    return new;
  end if;

  -- successful is terminal too, except for the one legal admin claw-back move below.
  if old.status = 'successful' and new.status is distinct from 'reversed' then
    if new is distinct from old then
      raise exception 'A successful withdrawal is final and cannot be changed (attempted: successful -> %).', new.status;
    end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    if not (
      -- bank: manual admin review — unchanged from 0001, which let an admin mark a
      -- pending request 'processing', 'successful' or 'failed' directly, in any order
      -- they chose ('processing' was always informational, never mandatory).
      (old.status = 'pending' and new.status in ('processing', 'successful', 'failed'))
      or (old.status = 'processing' and new.status in ('successful', 'failed'))      -- both methods
      or (old.status = 'successful' and new.status = 'reversed')                     -- admin claw-back, either method
    ) then
      raise exception 'Illegal withdrawal status change: % -> %.', old.status, new.status;
    end if;
  end if;

  if new.status = 'successful' and old.status is distinct from 'successful' then
    new.processed_at := now();
    if new.method = 'bank' then
      -- Unchanged from 0001: bank debits here, at approval, because it was never reserved.
      update teacher_profiles
        set wallet_balance = wallet_balance - new.amount
        where profile_id = new.teacher_id and wallet_balance >= new.amount;
      if not found then
        raise exception 'Insufficient wallet balance for withdrawal %', new.id;
      end if;
    end if;
    -- mpesa: nothing to debit — the amount was already reserved when this row was
    -- created (see check_withdrawal_amount above). No second ledger entry, ever.

  elsif new.status = 'failed' and old.status = 'processing' and new.method = 'mpesa' then
    -- The reservation must be released exactly once. wallet_ledger_withdrawal_key
    -- (0013) already makes a second withdrawal_reversal row for this withdrawal
    -- impossible even if this branch somehow ran twice.
    new.processed_at := now();
    update teacher_profiles
      set wallet_balance = wallet_balance + new.amount
      where profile_id = new.teacher_id;
    insert into wallet_ledger (account_type, teacher_id, entry_type, amount, balance_after, withdrawal_request_id)
    select 'teacher', new.teacher_id, 'withdrawal_reversal', new.amount, wallet_balance, new.id
    from teacher_profiles where profile_id = new.teacher_id;

  elsif new.status = 'failed' and old.status in ('pending', 'processing') then
    -- bank rejected before ever being reserved: nothing to release.
    new.processed_at := now();

  elsif new.status = 'reversed' and old.status = 'successful' then
    new.processed_at := now();
    update teacher_profiles
      set wallet_balance = wallet_balance + new.amount
      where profile_id = new.teacher_id;
    -- Ledger entry only for mpesa: bank's reversed path is intentionally left exactly
    -- as it was in 0001 (credit back, no ledger row) — bank is untouched by this phase.
    if new.method = 'mpesa' then
      insert into wallet_ledger (account_type, teacher_id, entry_type, amount, balance_after, withdrawal_request_id)
      select 'teacher', new.teacher_id, 'withdrawal_reversal', new.amount, wallet_balance, new.id
      from teacher_profiles where profile_id = new.teacher_id;
    end if;
  end if;

  return new;
end;
$$;

-- (trg_withdrawal_status_change already exists from 0001 and now runs the function above.)

-- Allow updating conversation_id / originator_conversation_id / result_code / result_desc
-- on an in-flight ('processing') row without that counting as a "status change" — the
-- B2C route attaches these right after Daraja accepts the request, before any result is
-- known. The state-machine trigger above only restricts STATUS transitions, so this needs
-- no extra rule — a same-status update already passes through untouched.

-- ------------------------------------------------------------
-- 4. Privileges
-- ------------------------------------------------------------

revoke all on function write_withdrawal_reservation_ledger() from public, anon, authenticated;

-- ############################################################################
-- ## migrations/0017_b2c_reconciliation.sql
-- ############################################################################

-- Modern Talent Hub — B2C reconciliation safety layer (multi-attempt withdrawals).
-- Run after 0016_coach_b2c_withdrawal.sql. Run this file ONCE.
--
-- Fixes a real gap in 0016: it stored one conversation_id per withdrawal_requests row.
-- If a first B2C attempt goes ambiguous (we don't know whether Safaricom received it) and
-- an admin later authorizes a second attempt, overwriting conversation_id would make a
-- LATE callback from the first attempt unmatchable — or worse, matchable to the wrong
-- attempt. This migration makes "one withdrawal, many B2C attempts" an explicit
-- one-to-many relationship instead.
--
-- Financial invariant, UNCHANGED from 0016: the wallet is debited exactly once, at
-- reservation (withdrawal creation) — never per attempt. A withdrawal is reversed at most
-- once, when the PARENT finally, conclusively reaches 'failed' — never per attempt. No
-- function in this migration touches wallet_balance or inserts into wallet_ledger except
-- through the existing handle_withdrawal_status_change() trigger, reused, not duplicated.
--
-- Core rule that makes multi-attempt safety work: an attempt can affect its parent
-- withdrawal ONLY while its own status is still 'requested' or 'accepted'. The instant a
-- new attempt is created, every other non-terminal attempt for that withdrawal is
-- atomically marked 'superseded' in the same transaction — so a late callback for an old
-- attempt can still update ITS OWN row (for audit) but structurally cannot reach the
-- wallet or the parent's status once superseded.

-- ------------------------------------------------------------
-- 0. Safety pre-check
-- ------------------------------------------------------------

do $$
begin
  if exists (select 1 from withdrawal_requests where status = 'review') then
    raise exception '0017 refused: a withdrawal already has status ''review'', which does not exist before this migration.';
  end if;
end $$;

-- ------------------------------------------------------------
-- 1. withdrawal_requests: the 'review' state and reconciliation bookkeeping
-- ------------------------------------------------------------

alter table withdrawal_requests drop constraint withdrawal_requests_status_check;
alter table withdrawal_requests add constraint withdrawal_requests_status_check
  check (status in ('pending', 'processing', 'review', 'successful', 'failed', 'reversed'));

alter table withdrawal_requests
  -- Set when a late/contradicting result arrives for an already-superseded attempt (e.g.
  -- it also reports success after a different attempt already finalized the withdrawal).
  -- The wallet ledger can never be wrong when this happens (it only ever reflects the one
  -- attempt that was actually authoritative) — but Safaricom may have sent real money
  -- twice, which software cannot undo. This is the loud, permanent flag for a human.
  add column needs_urgent_review boolean not null default false,
  -- Lease pair for the reconciliation sweep (below), so two sweep runs can't both grab
  -- the same stale row.
  add column reconciliation_claimed_at timestamptz,
  add column reconciliation_claimed_by uuid references profiles(id) on delete set null;

-- ------------------------------------------------------------
-- 2. withdrawal_b2c_attempts: one row per B2C request ever made for a withdrawal
-- ------------------------------------------------------------

create table withdrawal_b2c_attempts (
  id uuid primary key default gen_random_uuid(),
  withdrawal_request_id uuid not null references withdrawal_requests(id) on delete restrict,
  attempt_number int not null check (attempt_number >= 1),
  -- 'requested': we're about to call / have called Daraja and are waiting on its
  --   synchronous response. 'accepted': Daraja's synchronous response confirmed receipt
  --   (conversation_id is set). Both are "live" — see the partial unique index below.
  -- 'succeeded' / 'failed': this attempt was the one that resolved the withdrawal.
  -- 'ambiguous': we could not confirm Daraja even received the request (e.g. a network
  --   timeout calling paymentrequest) — distinct from 'failed', which means Daraja
  --   itself gave a definite rejection.
  -- 'superseded': a later attempt exists for the same withdrawal; this one can no longer
  --   affect the parent, no matter what result later arrives for it.
  status text not null default 'requested'
    check (status in ('requested', 'accepted', 'succeeded', 'failed', 'ambiguous', 'superseded')),
  conversation_id text,
  originator_conversation_id text,
  requested_at timestamptz not null default now(),
  accepted_at timestamptz,
  resolved_at timestamptz,
  provider_reference text,          -- TransactionReceipt from a success callback
  transaction_id text,              -- Daraja's top-level Result.TransactionID — not assumed
                                     -- identical to provider_reference; both are stored
  result_code integer,
  result_desc text,
  raw_response jsonb,               -- the callback payload (or initiation error), for audit
  created_at timestamptz not null default now()
);

create index withdrawal_b2c_attempts_withdrawal_idx on withdrawal_b2c_attempts (withdrawal_request_id, attempt_number);

-- A callback maps to exactly one attempt, ever, across every withdrawal — this is the
-- fix for 0016's flaw: the identifier lives on the attempt, permanently, never overwritten.
create unique index withdrawal_b2c_attempts_conversation_id_key
  on withdrawal_b2c_attempts (conversation_id) where conversation_id is not null;
create unique index withdrawal_b2c_attempts_originator_conversation_id_key
  on withdrawal_b2c_attempts (originator_conversation_id) where originator_conversation_id is not null;

create unique index withdrawal_b2c_attempts_number_key
  on withdrawal_b2c_attempts (withdrawal_request_id, attempt_number);

-- AT MOST ONE live (non-terminal, non-superseded) attempt per withdrawal at any moment.
-- This is what stops two concurrent retry authorizations from both creating a second
-- in-flight attempt — the second insert simply violates this index and rolls back.
create unique index withdrawal_b2c_attempts_one_live_key
  on withdrawal_b2c_attempts (withdrawal_request_id) where status in ('requested', 'accepted');

alter table withdrawal_b2c_attempts enable row level security;
create policy "withdrawal_b2c_attempts_admin_read" on withdrawal_b2c_attempts for select using (is_admin());
-- (No client write policy at all — every write goes through the SECURITY DEFINER
-- functions below, called with the service role.)
revoke all on withdrawal_b2c_attempts from anon, authenticated;
grant select on withdrawal_b2c_attempts to authenticated;

-- ------------------------------------------------------------
-- 3. withdrawal_reconciliation_log: append-only audit of every reconciliation decision
-- ------------------------------------------------------------

create table withdrawal_reconciliation_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  withdrawal_request_id uuid not null references withdrawal_requests(id) on delete restrict,
  attempt_id uuid references withdrawal_b2c_attempts(id) on delete restrict,
  event_type text not null check (event_type in (
    'attempt_created', 'attempt_resolved', 'attempt_superseded_late_result',
    'swept_to_review', 'retry_authorized', 'admin_resolved', 'urgent_review_flagged'
  )),
  actor uuid references profiles(id) on delete set null,  -- null for a service/system action
  reason text,                                             -- required for retry_authorized / admin_resolved
  detail jsonb
);

create index withdrawal_reconciliation_log_withdrawal_idx on withdrawal_reconciliation_log (withdrawal_request_id, created_at);

alter table withdrawal_reconciliation_log enable row level security;
create policy "withdrawal_reconciliation_log_admin_read" on withdrawal_reconciliation_log for select using (is_admin());
revoke all on withdrawal_reconciliation_log from anon, authenticated;
grant select on withdrawal_reconciliation_log to authenticated;

create or replace function log_withdrawal_reconciliation_event(
  p_withdrawal_id uuid, p_attempt_id uuid, p_event_type text, p_actor uuid, p_reason text, p_detail jsonb
) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into withdrawal_reconciliation_log (withdrawal_request_id, attempt_id, event_type, actor, reason, detail)
  values (p_withdrawal_id, p_attempt_id, p_event_type, p_actor, p_reason, p_detail);
end;
$$;

-- ------------------------------------------------------------
-- 4. State machine: add review, and the transitions around it
-- ------------------------------------------------------------

-- Replaces handle_withdrawal_status_change() (same name — 0001/0016's trigger already
-- points at it). Adds: processing -> review (stale/ambiguous), review -> processing
-- (admin-authorized retry — no wallet effect, the reservation is untouched), and
-- review -> successful/failed (a late callback for the attempt that was still active
-- when review was entered, or a direct admin override). Everything else is exactly as
-- 0016 left it.
create or replace function handle_withdrawal_status_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- needs_urgent_review / reconciliation_claimed_at / reconciliation_claimed_by are
  -- bookkeeping-only flags (0017), never financial state — they must stay settable even
  -- on a terminal row: a late, contradicting callback for a superseded/ambiguous attempt
  -- can arrive AFTER the parent has already finalized (see resolve_b2c_attempt), and that
  -- is exactly when a human most needs to be flagged. Excluding just these three columns
  -- from the immutability check (rather than comparing the whole row) keeps every
  -- financial/status field permanently frozen once terminal, while letting the flag through.
  if old.status in ('failed', 'reversed') then
    if (to_jsonb(new) - 'needs_urgent_review' - 'reconciliation_claimed_at' - 'reconciliation_claimed_by')
       is distinct from
       (to_jsonb(old) - 'needs_urgent_review' - 'reconciliation_claimed_at' - 'reconciliation_claimed_by') then
      raise exception 'A % withdrawal is final and cannot be changed (attempted: % -> %).', old.status, old.status, new.status;
    end if;
    return new;
  end if;

  if old.status = 'successful' and new.status is distinct from 'reversed' then
    if (to_jsonb(new) - 'needs_urgent_review' - 'reconciliation_claimed_at' - 'reconciliation_claimed_by')
       is distinct from
       (to_jsonb(old) - 'needs_urgent_review' - 'reconciliation_claimed_at' - 'reconciliation_claimed_by') then
      raise exception 'A successful withdrawal is final and cannot be changed (attempted: successful -> %).', new.status;
    end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'pending' and new.status in ('processing', 'successful', 'failed'))
      or (old.status = 'processing' and new.status in ('successful', 'failed', 'review'))
      or (old.status = 'review' and new.status in ('processing', 'successful', 'failed'))
      or (old.status = 'successful' and new.status = 'reversed')
    ) then
      raise exception 'Illegal withdrawal status change: % -> %.', old.status, new.status;
    end if;
  end if;

  if new.status = 'successful' and old.status is distinct from 'successful' then
    new.processed_at := now();
    if new.method = 'bank' then
      update teacher_profiles
        set wallet_balance = wallet_balance - new.amount
        where profile_id = new.teacher_id and wallet_balance >= new.amount;
      if not found then
        raise exception 'Insufficient wallet balance for withdrawal %', new.id;
      end if;
    end if;

  elsif new.status = 'failed' and old.status in ('processing', 'review') and new.method = 'mpesa' then
    new.processed_at := now();
    update teacher_profiles
      set wallet_balance = wallet_balance + new.amount
      where profile_id = new.teacher_id;
    insert into wallet_ledger (account_type, teacher_id, entry_type, amount, balance_after, withdrawal_request_id)
    select 'teacher', new.teacher_id, 'withdrawal_reversal', new.amount, wallet_balance, new.id
    from teacher_profiles where profile_id = new.teacher_id;

  elsif new.status = 'failed' and old.status = 'pending' then
    new.processed_at := now();

  elsif new.status = 'reversed' and old.status = 'successful' then
    new.processed_at := now();
    update teacher_profiles
      set wallet_balance = wallet_balance + new.amount
      where profile_id = new.teacher_id;
    if new.method = 'mpesa' then
      insert into wallet_ledger (account_type, teacher_id, entry_type, amount, balance_after, withdrawal_request_id)
      select 'teacher', new.teacher_id, 'withdrawal_reversal', new.amount, wallet_balance, new.id
      from teacher_profiles where profile_id = new.teacher_id;
    end if;
  end if;

  return new;
end;
$$;

-- ------------------------------------------------------------
-- 5. create_b2c_attempt: atomically start a new attempt, superseding any live one
-- ------------------------------------------------------------

-- Locks the PARENT withdrawal row first (this is the concurrency backbone: every
-- function in this migration that can affect a withdrawal's attempts locks the parent
-- row before doing anything, so Postgres's own row-lock queueing serializes them —
-- see resolve_b2c_attempt below for the other half of this). Requires the withdrawal to
-- currently be 'processing' — for attempt 1 this is true immediately after reservation;
-- for a retry, the caller flips 'review' -> 'processing' in the SAME transaction as this
-- call (see authorize_b2c_retry).
create or replace function create_b2c_attempt(p_withdrawal_id uuid)
returns withdrawal_b2c_attempts
language plpgsql security definer set search_path = public as $$
declare
  v_status text;
  v_next_number int;
  v_attempt withdrawal_b2c_attempts;
begin
  select status into v_status from withdrawal_requests where id = p_withdrawal_id for update;
  if not found then
    raise exception 'Withdrawal % not found.', p_withdrawal_id;
  end if;
  if v_status <> 'processing' then
    raise exception 'Cannot start a B2C attempt for withdrawal % in status %.', p_withdrawal_id, v_status;
  end if;

  -- Supersede any attempt still live — normally none for attempt 1; for a retry, this is
  -- exactly what makes the previous attempt's late callback harmless (its status is no
  -- longer 'requested'/'accepted', so resolve_b2c_attempt below will only ever record
  -- its result for audit, never touch the wallet or the parent again).
  update withdrawal_b2c_attempts
    set status = 'superseded'
    where withdrawal_request_id = p_withdrawal_id and status in ('requested', 'accepted');

  select coalesce(max(attempt_number), 0) + 1 into v_next_number
    from withdrawal_b2c_attempts where withdrawal_request_id = p_withdrawal_id;

  insert into withdrawal_b2c_attempts (withdrawal_request_id, attempt_number, status)
    values (p_withdrawal_id, v_next_number, 'requested')
    returning * into v_attempt;

  perform log_withdrawal_reconciliation_event(p_withdrawal_id, v_attempt.id, 'attempt_created', null, null,
    jsonb_build_object('attempt_number', v_next_number));

  return v_attempt;
end;
$$;

-- ------------------------------------------------------------
-- 6. resolve_b2c_attempt: apply a B2C result to the attempt (and, only if it's still
--    the live one, to the parent withdrawal)
-- ------------------------------------------------------------

-- p_result_code null means "Daraja accepted the request but we don't yet have a final
-- result" — used to record accepted_at/conversation_id right after initiation, without
-- resolving anything.
create or replace function resolve_b2c_attempt(
  p_attempt_id uuid,
  p_conversation_id text,
  p_originator_conversation_id text,
  p_result_code int,
  p_result_desc text,
  p_provider_reference text,
  p_transaction_id text,
  p_raw_response jsonb
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_attempt withdrawal_b2c_attempts;
  v_withdrawal_id uuid;
  v_withdrawal_status text;
  v_method text;
begin
  select withdrawal_request_id into v_withdrawal_id from withdrawal_b2c_attempts where id = p_attempt_id;
  if not found then
    raise exception 'B2C attempt % not found.', p_attempt_id;
  end if;

  -- Lock the PARENT first — the other half of the concurrency guarantee described in
  -- create_b2c_attempt above. Whichever of {this function, create_b2c_attempt} gets
  -- here first for a given withdrawal completes entirely before the other proceeds.
  select status, method into v_withdrawal_status, v_method from withdrawal_requests where id = v_withdrawal_id for update;

  -- Re-read the attempt AFTER acquiring the lock: if a concurrent retry authorization
  -- won the race, it already marked this attempt 'superseded' before we got here.
  select * into v_attempt from withdrawal_b2c_attempts where id = p_attempt_id;

  if v_attempt.conversation_id is null and p_conversation_id is not null then
    update withdrawal_b2c_attempts set conversation_id = p_conversation_id where id = p_attempt_id;
  end if;
  if v_attempt.originator_conversation_id is null and p_originator_conversation_id is not null then
    update withdrawal_b2c_attempts set originator_conversation_id = p_originator_conversation_id where id = p_attempt_id;
  end if;

  -- p_result_code null: this call is only attaching identifiers right after Daraja's
  -- synchronous accept (no result yet) — mark 'accepted' if still live, change nothing else.
  if p_result_code is null then
    if v_attempt.status = 'requested' then
      update withdrawal_b2c_attempts set status = 'accepted', accepted_at = now() where id = p_attempt_id;
      return 'accepted';
    end if;
    return 'no_op';
  end if;

  if v_attempt.status not in ('requested', 'accepted') then
    -- Not the live attempt (already superseded, or already resolved by a duplicate
    -- delivery of this same callback) — record the result for audit only.
    update withdrawal_b2c_attempts
      set result_code = p_result_code, result_desc = p_result_desc,
          provider_reference = coalesce(provider_reference, p_provider_reference),
          transaction_id = coalesce(transaction_id, p_transaction_id),
          raw_response = p_raw_response, resolved_at = coalesce(resolved_at, now())
      where id = p_attempt_id;

    if p_result_code = 0 and v_attempt.status <> 'succeeded' then
      -- A non-live attempt claiming success, when it wasn't already known to have
      -- succeeded, is exactly the dangerous contradiction — whether it was 'superseded'
      -- (a later attempt may also complete), 'ambiguous' (we assumed the worst and may
      -- have since resolved this withdrawal another way), or even 'failed' (a late
      -- success reversing an earlier recorded failure). Software cannot know whether
      -- Safaricom actually paid out twice, or paid out after being told it hadn't. Flag
      -- loudly rather than silently discarding it.
      update withdrawal_requests set needs_urgent_review = true where id = v_withdrawal_id;
      perform log_withdrawal_reconciliation_event(v_withdrawal_id, p_attempt_id, 'urgent_review_flagged', null,
        format('A non-live B2C attempt (previously %s) reported success — this withdrawal may have already been resolved another way.', v_attempt.status),
        p_raw_response);
    else
      perform log_withdrawal_reconciliation_event(v_withdrawal_id, p_attempt_id, 'attempt_superseded_late_result', null, null, p_raw_response);
    end if;
    return 'superseded_recorded';
  end if;

  -- This IS the live attempt. Resolve it, and only it can move the parent. The parent's
  -- own conversation_id/provider_reference/result_code/result_desc columns (from 0016)
  -- are kept in sync with the resolving attempt too — the admin/teacher UI (e.g.
  -- app/admin/withdrawals/page.tsx) reads provider_reference straight off
  -- withdrawal_requests, same as it does for bank withdrawals, and shouldn't need to know
  -- about the attempts table to show a receipt.
  if p_result_code = 0 then
    update withdrawal_b2c_attempts
      set status = 'succeeded', result_code = 0, result_desc = p_result_desc,
          provider_reference = p_provider_reference, transaction_id = p_transaction_id,
          raw_response = p_raw_response, resolved_at = now()
      where id = p_attempt_id;
    update withdrawal_requests
      set status = 'successful', conversation_id = coalesce(v_attempt.conversation_id, p_conversation_id),
          originator_conversation_id = coalesce(v_attempt.originator_conversation_id, p_originator_conversation_id),
          provider_reference = p_provider_reference, result_code = 0, result_desc = p_result_desc
      where id = v_withdrawal_id;
  else
    update withdrawal_b2c_attempts
      set status = 'failed', result_code = p_result_code, result_desc = p_result_desc,
          raw_response = p_raw_response, resolved_at = now()
      where id = p_attempt_id;
    update withdrawal_requests
      set status = 'failed', conversation_id = coalesce(v_attempt.conversation_id, p_conversation_id),
          originator_conversation_id = coalesce(v_attempt.originator_conversation_id, p_originator_conversation_id),
          result_code = p_result_code, result_desc = p_result_desc
      where id = v_withdrawal_id;
  end if;

  perform log_withdrawal_reconciliation_event(v_withdrawal_id, p_attempt_id, 'attempt_resolved', null, null,
    jsonb_build_object('result_code', p_result_code));

  return case when p_result_code = 0 then 'resolved_successful' else 'resolved_failed' end;
end;
$$;

-- ------------------------------------------------------------
-- 7. mark_attempt_ambiguous: attempt 1 (or a retry) failed to even get a confirmed
--    response from Daraja — record it, but do NOT touch the parent (we don't know
--    whether Daraja received it). The parent stays 'processing'; the reconciliation
--    sweep (application-side, see lib/mpesa-withdrawals.ts) will later move it to 'review'.
-- ------------------------------------------------------------

create or replace function mark_attempt_ambiguous(p_attempt_id uuid, p_detail text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_withdrawal_id uuid;
begin
  select withdrawal_request_id into v_withdrawal_id from withdrawal_b2c_attempts where id = p_attempt_id;
  update withdrawal_b2c_attempts
    set status = 'ambiguous', result_desc = p_detail, resolved_at = now()
    where id = p_attempt_id and status in ('requested', 'accepted');
  perform log_withdrawal_reconciliation_event(v_withdrawal_id, p_attempt_id, 'attempt_resolved', null,
    'B2C request could not be confirmed (network/timeout) — withdrawal left processing pending reconciliation.', null);
end;
$$;

-- ------------------------------------------------------------
-- 8. authorize_b2c_retry: admin-only, requires 'review', requires a reason
-- ------------------------------------------------------------

create or replace function authorize_b2c_retry(p_withdrawal_id uuid, p_admin_id uuid, p_reason text)
returns withdrawal_b2c_attempts
language plpgsql security definer set search_path = public as $$
declare
  v_attempt withdrawal_b2c_attempts;
begin
  if p_reason is null or length(trim(p_reason)) < 10 then
    raise exception 'A written justification (at least 10 characters) is required to authorize a B2C retry.';
  end if;

  update withdrawal_requests set status = 'processing' where id = p_withdrawal_id and status = 'review';
  if not found then
    raise exception 'Withdrawal % is not in review — cannot authorize a retry.', p_withdrawal_id;
  end if;

  v_attempt := create_b2c_attempt(p_withdrawal_id);

  perform log_withdrawal_reconciliation_event(p_withdrawal_id, v_attempt.id, 'retry_authorized', p_admin_id, p_reason, null);

  return v_attempt;
end;
$$;

-- ------------------------------------------------------------
-- 9. admin_resolve_withdrawal: a direct admin override with no new B2C attempt —
--    e.g. the admin confirmed via Safaricom's own records that a prior attempt did (or
--    did not) actually pay, without needing to send anything new.
-- ------------------------------------------------------------

create or replace function admin_resolve_withdrawal(
  p_withdrawal_id uuid, p_outcome text, p_admin_id uuid, p_reason text, p_provider_reference text
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_live_attempt_id uuid;
begin
  if p_outcome not in ('successful', 'failed') then
    raise exception 'admin_resolve_withdrawal outcome must be ''successful'' or ''failed''.';
  end if;
  if p_reason is null or length(trim(p_reason)) < 10 then
    raise exception 'A written justification (at least 10 characters) is required to resolve a withdrawal manually.';
  end if;

  -- Prefer a still-live attempt, but an 'ambiguous' one (the common real-world case — a
  -- timeout is exactly when an admin needs to step in) is also the "current" attempt as
  -- far as this withdrawal is concerned, and should be closed out with the admin's
  -- determination too, not left permanently unresolved in its own record.
  select id into v_live_attempt_id from withdrawal_b2c_attempts
    where withdrawal_request_id = p_withdrawal_id and status in ('requested', 'accepted', 'ambiguous')
    order by attempt_number desc limit 1;

  if v_live_attempt_id is not null then
    update withdrawal_b2c_attempts
      set status = (case when p_outcome = 'successful' then 'succeeded' else 'failed' end),
          provider_reference = coalesce(provider_reference, p_provider_reference),
          resolved_at = now(), result_desc = 'Resolved manually by admin: ' || p_reason
      where id = v_live_attempt_id;
  end if;

  update withdrawal_requests set status = p_outcome,
    provider_reference = coalesce(provider_reference, p_provider_reference)
    where id = p_withdrawal_id and status = 'review';
  if not found then
    raise exception 'Withdrawal % is not in review — cannot resolve manually.', p_withdrawal_id;
  end if;

  perform log_withdrawal_reconciliation_event(p_withdrawal_id, v_live_attempt_id, 'admin_resolved', p_admin_id, p_reason,
    jsonb_build_object('outcome', p_outcome));
end;
$$;

-- ------------------------------------------------------------
-- 10. sweep claim: one guarded UPDATE, called repeatedly by the application with a list
--     of candidate ids (found via a plain SELECT, no function needed for that part —
--     the concurrency-critical piece is this claim, not the candidate search).
-- ------------------------------------------------------------

create or replace function claim_withdrawal_for_reconciliation(p_withdrawal_id uuid, p_actor uuid, p_lease_minutes int)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update withdrawal_requests
    set reconciliation_claimed_at = now(), reconciliation_claimed_by = p_actor
    where id = p_withdrawal_id
      and status = 'processing'
      and (reconciliation_claimed_at is null or reconciliation_claimed_at < now() - make_interval(mins => p_lease_minutes));
  return found;
end;
$$;

create or replace function sweep_withdrawal_to_review(p_withdrawal_id uuid, p_reason text)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_live_attempt_id uuid;
begin
  update withdrawal_requests set status = 'review' where id = p_withdrawal_id and status = 'processing';
  if not found then
    return false;
  end if;

  select id into v_live_attempt_id from withdrawal_b2c_attempts
    where withdrawal_request_id = p_withdrawal_id and status in ('requested', 'accepted');

  perform log_withdrawal_reconciliation_event(p_withdrawal_id, v_live_attempt_id, 'swept_to_review', null, p_reason, null);
  return true;
end;
$$;

-- ------------------------------------------------------------
-- 11. Privileges
-- ------------------------------------------------------------

revoke all on function log_withdrawal_reconciliation_event(uuid, uuid, text, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function create_b2c_attempt(uuid) from public, anon, authenticated;
revoke all on function resolve_b2c_attempt(uuid, text, text, int, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function mark_attempt_ambiguous(uuid, text) from public, anon, authenticated;
revoke all on function authorize_b2c_retry(uuid, uuid, text) from public, anon, authenticated;
revoke all on function admin_resolve_withdrawal(uuid, text, uuid, text, text) from public, anon, authenticated;
revoke all on function claim_withdrawal_for_reconciliation(uuid, uuid, int) from public, anon, authenticated;
revoke all on function sweep_withdrawal_to_review(uuid, text) from public, anon, authenticated;

-- ############################################################################
-- ## migrations/0018_message_edit_delete.sql
-- ############################################################################

-- Modern Talent Hub — edit and delete your own messages.
-- Run after 0017_b2c_reconciliation.sql. Adds two columns and two functions; nothing is removed.
--
-- Rules (decided with the site owner):
--   * A person can edit or delete ONLY a message they sent. The database checks this itself, so a
--     bug in application code can never let one person change the other person's words.
--   * Editing changes the text only (a PDF can't be swapped), keeps the message's place in the
--     conversation, and stamps edited_at so both people see an "Edited" label. Saving text that is
--     unchanged is not an edit. Editing follows the same rules as sending: it is refused while the
--     conversation is closed or paused, exactly like a new message.
--   * Deleting erases the CONTENT but keeps the row: the text is wiped, any attached PDF is detached
--     (the server then removes the file from storage) and deleted_at is set, so the other person
--     sees "This message was deleted" instead of a gap in the conversation. Deleting your own
--     message stays possible after a conversation has closed, so a person can always take their
--     own words back; it is refused only where the person couldn't read the thread at all.
--   * Same security model as 0011: no browser can write to messages. Both functions are callable
--     by the server (service role) only, and they re-check who is asking on every call. A person
--     who is not in the conversation gets "message not found", never a hint that it exists.

-- ------------------------------------------------------------
-- Columns
-- ------------------------------------------------------------

alter table messages
  add column edited_at  timestamptz,
  add column deleted_at timestamptz;

-- A deleted message has no content left, so the "at least one visible character" rule from 0011
-- must let it through — and only it.
alter table messages drop constraint messages_has_content;
alter table messages add constraint messages_has_content check (
  deleted_at is not null
  or body ~ '[^\s ​　]'
  or attachment_path is not null
);

-- A deleted message really is empty: nothing of the original text or file may remain on the row.
alter table messages add constraint messages_deleted_is_empty check (
  deleted_at is null
  or (body = '' and attachment_path is null and attachment_name is null and attachment_size is null and edited_at is null)
);

-- ------------------------------------------------------------
-- Editing
-- ------------------------------------------------------------

-- 'edited' or 'unchanged'. Raises messaging:<reason> when it isn't allowed:
--   message_not_found  no such message, or the caller isn't in its conversation
--   not_yours          the caller is in the conversation but didn't send this message
--   message_deleted    the message was deleted
--   closed / not_cleared / awaiting_student   the same reasons sending can be refused (see messaging_can_send)
--   too_long / edit_empty   the new text breaks the same limits as a new message
create or replace function edit_message(p_user uuid, p_message uuid, p_body text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  m messages%rowtype;
  c conversations%rowtype;
  v_status text;
  v_body text := regexp_replace(coalesce(p_body, ''), '^[\s ​　]+|[\s ​　]+$', '', 'g');
begin
  -- Lock the message so two changes to it at once are applied one after the other.
  select * into m from messages where id = p_message for update;
  if not found then
    raise exception 'messaging:message_not_found';
  end if;

  select * into c from conversations where id = m.conversation_id;
  if p_user is null or p_user not in (c.student_id, c.teacher_id) then
    raise exception 'messaging:message_not_found';
  end if;
  if m.sender_id <> p_user then
    raise exception 'messaging:not_yours';
  end if;
  if m.deleted_at is not null then
    raise exception 'messaging:message_deleted';
  end if;

  v_status := messaging_can_send(p_user, m.conversation_id);
  if v_status <> 'ok' then
    raise exception 'messaging:%', v_status;
  end if;

  if char_length(v_body) > 2000 then
    raise exception 'messaging:too_long';
  end if;
  -- Without a PDF a message needs text; with one, the text may be removed and the file stays.
  if v_body = '' and m.attachment_path is null then
    raise exception 'messaging:edit_empty';
  end if;

  if v_body = m.body then
    return 'unchanged';
  end if;

  update messages set body = v_body, edited_at = now() where id = m.id;
  return 'edited';
end;
$$;

-- ------------------------------------------------------------
-- Deleting
-- ------------------------------------------------------------

-- Erases the message's content (see the rules above) and returns the storage path of the PDF that
-- was attached, or null if there was none (or it was already deleted — deleting twice is harmless).
-- The server removes that file from the private bucket afterwards. Raises the same
-- message_not_found / not_yours reasons as edit_message, and not_cleared when the person couldn't
-- read the thread at all. A closed conversation still allows deleting your own message.
create or replace function delete_message(p_user uuid, p_message uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare
  m messages%rowtype;
  c conversations%rowtype;
  v_status text;
begin
  select * into m from messages where id = p_message for update;
  if not found then
    raise exception 'messaging:message_not_found';
  end if;

  select * into c from conversations where id = m.conversation_id;
  if p_user is null or p_user not in (c.student_id, c.teacher_id) then
    raise exception 'messaging:message_not_found';
  end if;
  if m.sender_id <> p_user then
    raise exception 'messaging:not_yours';
  end if;

  v_status := messaging_can_send(p_user, m.conversation_id);
  if v_status in ('not_found', 'not_cleared') then
    raise exception 'messaging:%', v_status;
  end if;

  if m.deleted_at is not null then
    return null;
  end if;

  update messages
     set body = '',
         attachment_path = null,
         attachment_name = null,
         attachment_size = null,
         edited_at = null,
         deleted_at = now()
   where id = m.id;
  return m.attachment_path;
end;
$$;

-- ------------------------------------------------------------
-- Who can call them: the server only (the same as every other messaging function)
-- ------------------------------------------------------------

revoke all on function edit_message(uuid, uuid, text) from public, anon, authenticated;
revoke all on function delete_message(uuid, uuid) from public, anon, authenticated;

grant execute on function edit_message(uuid, uuid, text) to service_role;
grant execute on function delete_message(uuid, uuid) to service_role;

-- ############################################################################
-- ## migrations/0019_student_teacher_directory.sql
-- ############################################################################

-- Modern Talent Hub — student "Find your teacher or coach" directory.
-- Run after 0018_message_edit_delete.sql. Adds NEW objects only; nothing existing is changed.
--
-- Who a student may find (no new permission system — this is the messaging rule from 0011):
--   * A teacher is listed for a student only while the student has an ACTIVE subscription to one of
--     that teacher's activities (messaging_active_subscription: status 'active', not past its period
--     end, and the subscription's teacher is the activity's own teacher).
--   * The teacher must be an approved teacher, and both people must be age-cleared (age_cleared():
--     an adult, or an under-18 whose guardian approved the account) — exactly what _open_conversation()
--     requires before a conversation can exist, so everyone in the list can actually be messaged.
--   * Nothing else counts. A teacher who merely exists, has a published lesson, or is approved but is
--     not connected to the student through a subscription is never returned.
--
-- Security model — the same as messaging: the browser cannot call these functions. The server works
-- out who is asking from the login and calls them with the service role; the rule is checked here in
-- the database on every call, so a bug in application code cannot widen the list.
--
-- What a student can learn about a teacher: id, display name, avatar path, specialty, bio, and the
-- titles of the activities the student is enrolled in with that teacher. Never email, phone, payout
-- details, wallet balance, or anything else from teacher_profiles / profiles.

-- ------------------------------------------------------------
-- The directory (list, search, one teacher)
-- ------------------------------------------------------------

-- p_terms: the search words, already trimmed and split by the server. A teacher matches when EVERY
--          word appears somewhere in their full name, in any order and any capitalisation, so
--          "david", "PAGNI", "pag", "dav pag" and "pagni david" all find "David Pagni". LIKE
--          wildcards typed by the person are treated as plain characters.
-- p_limit: how many rows to return, at most 51 (the server asks for one more than it shows, to
--          know whether there is a next page).
-- p_after_name / p_after_id: where the previous page ended (keyset paging on (sort_name, teacher_id)),
--          so page N costs the same as page 1 and no one loads everyone at once.
-- p_teacher: when set, only that teacher (used by the profile page). The same rule applies, so a
--          teacher the student may not find returns no row — indistinguishable from "no such teacher".
create or replace function student_directory(
  p_student uuid,
  p_terms text[] default '{}',
  p_limit int default 12,
  p_after_name text default null,
  p_after_id uuid default null,
  p_teacher uuid default null
)
returns table (
  teacher_id uuid,
  sort_name text,
  full_name text,
  avatar_url text,
  specialty text,
  bio text,
  activities jsonb,
  conversation_id uuid
)
language sql stable security definer set search_path = public as $$
  with mine as (
    -- The student's own active enrolments, grouped by teacher.
    select s.teacher_id,
           jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title) order by a.title, a.id) as activities
    from subscriptions s
    join activities a on a.id = s.activity_id and a.teacher_id = s.teacher_id
    where s.student_id = p_student
      and s.status = 'active'
      and (s.current_period_end is null or s.current_period_end > now())
      and (p_teacher is null or s.teacher_id = p_teacher)
    group by s.teacher_id
  )
  select p.id,
         lower(p.full_name),
         p.full_name,
         p.avatar_url,
         tp.specialty,
         tp.bio,
         mine.activities,
         c.id
  from mine
  join profiles p on p.id = mine.teacher_id and p.role = 'teacher'
  join teacher_profiles tp on tp.profile_id = p.id
  left join conversations c on c.student_id = p_student and c.teacher_id = p.id
  where exists (select 1 from profiles ps where ps.id = p_student and ps.role = 'student')
    -- the very same checks that start_conversation_as_teacher / _open_conversation make
    and messaging_relationship(p_student, p.id)
    and age_cleared(p_student)
    and age_cleared(p.id)
    and not exists (
      select 1
      from unnest((coalesce(p_terms, '{}'::text[]))[1:5]) as t(term)
      where t.term <> ''
        and p.full_name not ilike '%' || replace(replace(replace(t.term, '\', '\\'), '%', '\%'), '_', '\_') || '%' escape '\'
    )
    and (p_after_name is null or (lower(p.full_name), p.id) > (p_after_name, coalesce(p_after_id, '00000000-0000-0000-0000-000000000000'::uuid)))
  order by lower(p.full_name), p.id
  limit least(greatest(coalesce(p_limit, 12), 1), 51);
$$;

-- Keeps the ordering above cheap however many teachers there are.
create index if not exists profiles_teacher_name_idx on profiles (lower(full_name), id) where role = 'teacher';

-- ------------------------------------------------------------
-- Messaging a teacher from the directory
-- ------------------------------------------------------------

-- Student → a teacher they have an active subscription with. The mirror of
-- start_conversation_as_teacher(): the subscription is the relationship, and _open_conversation()
-- gets or creates THE ONE conversation for the pair (unique (student_id, teacher_id)), so pressing
-- "Message" twice, or from two devices, can never produce a second conversation.
create or replace function start_conversation_as_student(p_student uuid, p_teacher uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
begin
  if not messaging_active_subscription(p_student, p_teacher) then
    raise exception 'messaging:not_allowed';
  end if;
  return _open_conversation(p_student, p_teacher);
end;
$$;

-- ------------------------------------------------------------
-- Privileges: server (service role) only
-- ------------------------------------------------------------

revoke all on function student_directory(uuid, text[], int, text, uuid, uuid) from public, anon, authenticated;
revoke all on function start_conversation_as_student(uuid, uuid) from public, anon, authenticated;

grant execute on function student_directory(uuid, text[], int, text, uuid, uuid) to service_role;
grant execute on function start_conversation_as_student(uuid, uuid) to service_role;

-- ############################################################################
-- ## migrations/0020_profile_pictures.sql
-- ############################################################################

-- Modern Talent Hub — coach profile pictures.
-- Run after 0019_student_teacher_directory.sql. Safe to run more than once.
--
-- Until now the "avatars" storage bucket was public, any signed-in person could upload ANYTHING (any
-- type, any size) into their own folder straight from the browser, and anyone could change their own
-- profiles.avatar_url to any text. Nothing in the app used either. Now that students see coaches'
-- pictures, both are closed and the upload goes through the server, the same way message PDFs do:
--
--   1. The server (service role) hands a coach a ONE-TIME upload link for a path the server chose
--      (<coach id>/<random id>.jpg|png|webp). The browser never picks a path.
--   2. The server looks at what was actually uploaded — real file type, size, and image dimensions —
--      and deletes it if it isn't a normal JPEG, PNG or WebP photo.
--   3. Only then does it call set_profile_avatar(), which records the path on the coach's profile.
--      Replacing or removing a picture deletes the old file, so nothing piles up.
--
-- After this migration:
--   * the bucket accepts only JPEG, PNG and WebP, at most 1 MB per file (the app shrinks photos to
--     about 512 pixels before uploading, so real photos are far smaller)
--   * the browser can neither write to the bucket nor list it. Pictures are still served from the
--     bucket's public web address, which is how students' browsers load them
--   * profiles.avatar_url can be changed only by the server (service role / SQL), never from a browser
--     session — so nobody can point a profile at an outside web address or someone else's file
--   * only a TEACHER (coach) account can have a picture

-- ------------------------------------------------------------
-- The bucket
-- ------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 0001 let every signed-in user write anything into their own folder, and let everyone list the whole
-- bucket. A public bucket does not need a read policy to serve files, so removing it only stops
-- listing; and uploads now use server-issued links, which need no policy.
drop policy if exists "avatars_owner_write" on storage.objects;
drop policy if exists "avatars_public_read" on storage.objects;

-- ------------------------------------------------------------
-- profiles.avatar_url: server only
-- ------------------------------------------------------------

-- Same idea as guard_profile_role (0004): only calls that come through the API with a visitor's or a
-- signed-in user's key are restricted. The service role, the SQL Editor and the database's own
-- triggers (where auth.role() is 'service_role' or null) are unaffected.
create or replace function guard_profile_avatar()
returns trigger language plpgsql as $$
begin
  if new.avatar_url is distinct from old.avatar_url and auth.role() in ('anon', 'authenticated') then
    raise exception 'A profile picture can only be changed from the profile picture settings.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_profile_avatar on profiles;
create trigger trg_guard_profile_avatar
  before update on profiles
  for each row execute function guard_profile_avatar();

-- ------------------------------------------------------------
-- Setting and removing a picture (server / service role only)
-- ------------------------------------------------------------

-- Records the picture a coach has just uploaded and returns the one it replaces (or null), so the
-- server can delete that old file. The path must be exactly <this coach's id>/<uuid>.jpg|png|webp —
-- the only shape of path the server ever creates — so a profile can never point at another person's
-- file or at anything outside the bucket. Failures are raised as "avatar:<reason>".
create or replace function set_profile_avatar(p_user uuid, p_path text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_old text;
begin
  if p_user is null or not exists (select 1 from profiles where id = p_user and role = 'teacher') then
    raise exception 'avatar:not_allowed';
  end if;
  if p_path is null
     or p_path !~ ('^' || p_user::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$') then
    raise exception 'avatar:bad_path';
  end if;

  select avatar_url into v_old from profiles where id = p_user for update;
  update profiles set avatar_url = p_path where id = p_user;
  return v_old;
end;
$$;

-- Removes the coach's picture and returns the path it had (or null).
create or replace function clear_profile_avatar(p_user uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_old text;
begin
  if p_user is null or not exists (select 1 from profiles where id = p_user and role = 'teacher') then
    raise exception 'avatar:not_allowed';
  end if;
  select avatar_url into v_old from profiles where id = p_user for update;
  update profiles set avatar_url = null where id = p_user;
  return v_old;
end;
$$;

revoke all on function set_profile_avatar(uuid, text) from public, anon, authenticated;
revoke all on function clear_profile_avatar(uuid) from public, anon, authenticated;
grant execute on function set_profile_avatar(uuid, text) to service_role;
grant execute on function clear_profile_avatar(uuid) to service_role;

-- ############################################################################
-- ## migrations/0021_discoverable_coaches.sql
-- ############################################################################

-- Modern Talent Hub — let students discover coaches and teachers without first subscribing.
-- Run after 0020_profile_pictures.sql. Safe to run more than once.
--
-- 0019 listed only the teachers a student was already subscribed to. That made the directory useless
-- for finding someone NEW. This replaces student_directory() so a student can browse every teacher or
-- coach that the platform already shows to students — and nobody else:
--
--   * the teacher is approved (teacher_profiles.approved, set by an administrator), and finished account
--     setup (age_cleared(), the same Stage 2 rule messaging uses), and
--   * they have something students can already see: at least one PUBLISHED activity or PUBLISHED lesson.
--     (Published activities already show the teacher's name to every signed-in student in the Activities
--     list, so the directory reveals nothing new about who they are.)
--
-- A teacher who is unapproved, hasn't finished setup, or has nothing published is never returned. A
-- student whose own account setup is incomplete sees nobody.
--
-- What a student can learn about a teacher is unchanged: id, display name, picture path, specialty, bio and
-- the titles of their published activities. Never email, phone, payout details, wallet or any other column.
--
-- Messaging is NOT loosened. 0011 says the only student–teacher relationship is an active activity
-- subscription, so the list says, per teacher, whether the student can message them today (can_message) —
-- and start_conversation_as_student() from 0019 still enforces that on every call. A student who has no
-- subscription gets "View profile" and the teacher's activities instead of a Message button.
--
-- Same security model as before: service role only, checked in the database on every call. The browser
-- cannot call this function.

drop function if exists student_directory(uuid, text[], int, text, uuid, uuid);

-- p_terms:       search words, already trimmed and split by the server. A teacher matches when EVERY word
--                appears somewhere in their full name (any order, any capitalisation, partial words fine).
--                LIKE wildcards typed by the person are plain characters.
-- p_limit:       at most 51 rows (the server asks for one more than it shows, to know if there is a next page).
-- p_after_name / p_after_id: where the previous page ended (keyset paging), so page N costs like page 1.
-- p_teacher:     when set, only that teacher (the profile page). The same rule applies, so a teacher the
--                student may not find is indistinguishable from "no such teacher".
-- kind:          'Coach' when they have a published activity, otherwise 'Teacher' (lessons only).
-- activities:    up to 6 of their published activities (id, title), by title.
-- conversation_id / can_message: THIS student's existing conversation with them, and whether they may message today.
create or replace function student_directory(
  p_student uuid,
  p_terms text[] default '{}',
  p_limit int default 12,
  p_after_name text default null,
  p_after_id uuid default null,
  p_teacher uuid default null
)
returns table (
  teacher_id uuid,
  sort_name text,
  full_name text,
  avatar_url text,
  specialty text,
  bio text,
  kind text,
  activities jsonb,
  conversation_id uuid,
  can_message boolean
)
language sql stable security definer set search_path = public as $$
  select p.id,
         lower(p.full_name),
         p.full_name,
         p.avatar_url,
         tp.specialty,
         tp.bio,
         case when pa.n > 0 then 'Coach' else 'Teacher' end,
         coalesce(pa.items, '[]'::jsonb),
         c.id,
         messaging_relationship(p_student, p.id)
  from profiles p
  join teacher_profiles tp on tp.profile_id = p.id and tp.approved
  left join lateral (
    select count(*) as n,
           jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title) order by x.title, x.id) as items
    from (
      select a.id, a.title
      from activities a
      where a.teacher_id = p.id and a.status = 'published'
      order by a.title, a.id
      limit 6
    ) x
  ) pa on true
  left join conversations c on c.student_id = p_student and c.teacher_id = p.id
  where p.role = 'teacher'
    and exists (select 1 from profiles ps where ps.id = p_student and ps.role = 'student')
    and age_cleared(p_student)
    and age_cleared(p.id)
    and (p_teacher is null or p.id = p_teacher)
    -- something students can already see
    and (pa.n > 0 or exists (select 1 from lessons l where l.teacher_id = p.id and l.status = 'published'))
    and not exists (
      select 1
      from unnest((coalesce(p_terms, '{}'::text[]))[1:5]) as t(term)
      where t.term <> ''
        and p.full_name not ilike '%' || replace(replace(replace(t.term, '\', '\\'), '%', '\%'), '_', '\_') || '%' escape '\'
    )
    and (p_after_name is null or (lower(p.full_name), p.id) > (p_after_name, coalesce(p_after_id, '00000000-0000-0000-0000-000000000000'::uuid)))
  order by lower(p.full_name), p.id
  limit least(greatest(coalesce(p_limit, 12), 1), 51);
$$;

-- Keep "does this teacher have anything published" cheap however many activities and lessons exist.
create index if not exists activities_published_teacher_idx on activities (teacher_id) where status = 'published';
create index if not exists lessons_published_teacher_idx on lessons (teacher_id) where status = 'published';

revoke all on function student_directory(uuid, text[], int, text, uuid, uuid) from public, anon, authenticated;
grant execute on function student_directory(uuid, text[], int, text, uuid, uuid) to service_role;

-- ############################################################################
-- ## migrations/0022_remove_coach_activation_fee.sql
-- ############################################################################

-- Modern Talent Hub — retire the coach activation fee.
--
-- Business rule: posting lessons and activities is FREE for coaches and teachers. The only money that moves
-- is a student/parent payment, split 70% coach / 30% MTH by the existing handle_transaction_completed()
-- trigger (0013). That is not touched here.
--
-- This removes everything 0002_coach_activation_fee.sql added for the one-time coach fee:
--   * the coach_activation_fee_kes setting (and the CHECK that validated it)
--   * the coach_activation_payments table and its trigger/function
--   * teacher_profiles.activated / activated_at and their guard trigger/function
--
-- Run AFTER the matching app release is live (that release no longer reads any of these). Safe to re-run.

-- 1. The fee setting. platform_settings_history keeps the audit trail of past values.
delete from platform_settings where key = 'coach_activation_fee_kes';
alter table platform_settings drop constraint if exists coach_activation_fee_valid;

comment on table platform_settings is
  'Admin-editable platform configuration. Key payments_enabled = whether students are charged for priced activities.';

-- 2. Activation payments. Money records are never dropped silently: if any row exists the table is kept
--    (and nothing reads it any more); production had none.
do $$
begin
  if to_regclass('public.coach_activation_payments') is not null then
    if exists (select 1 from coach_activation_payments) then
      raise notice 'coach_activation_payments holds rows, so it was kept for the records. Drop it by hand once they are archived.';
    else
      drop trigger if exists trg_activation_completed on coach_activation_payments;
      drop table coach_activation_payments;
    end if;
  end if;
end $$;
-- Only drop the trigger function once the table (its only user) is gone.
do $$
begin
  if to_regclass('public.coach_activation_payments') is null then
    drop function if exists handle_activation_completed();
  end if;
end $$;

-- 3. The activation flag on coaches. Nothing is gated on it any more, so every approved coach can publish.
drop trigger if exists trg_guard_teacher_activation on teacher_profiles;
drop function if exists guard_teacher_activation_columns();
alter table teacher_profiles drop column if exists activated;
alter table teacher_profiles drop column if exists activated_at;

-- ############################################################################
-- ## migrations/0023_directory_by_subject_and_activity.sql
-- ############################################################################

-- Modern Talent Hub — teacher-first discovery for Subjects and Activities.
-- Run after 0022_remove_coach_activation_fee.sql (or 0021 — they do not depend on each other). Safe to run more than once.
--
-- When a student opens "Subjects" or "Activities" they now see PEOPLE first: every teacher (Subjects) or
-- coach (Activities), and can narrow that to the ones who offer one subject or one activity. This extends
-- student_directory() (0021) with three optional filters, so the same rule decides who may be found:
--
--   p_offer       'subjects'   -> only people with at least one PUBLISHED lesson   (the "All Teachers" list)
--                 'activities' -> only people with at least one PUBLISHED activity  (the "All Coaches" list)
--                 null         -> everyone the directory already shows (unchanged)
--                 anything else returns nobody.
--   p_subject     a subjects.id: only people with a PUBLISHED lesson in that subject.
--   p_activities  activity names/ids (any capitalisation), e.g. {Karate,karate}: only people with a PUBLISHED
--                 activity of that type. activities.activity_type holds the activity's display name ("Karate").
--                 null = no filter; an empty list matches nobody.
--
-- p_terms (the search words) now match name, specialty, subject names and activity title/type — see the
-- "Search" note in the function. Name-only searches behave as before.
--
-- Nothing is hard-coded: a teacher is under a subject because they published a lesson in it, and under an
-- activity because they published that activity. A coach who offers Karate and Taekwondo appears under both;
-- ten teachers with Mathematics lessons all appear under Mathematics.
--
-- New column: subjects = up to 6 {id, name} of the subjects they have published lessons in (by name).
-- What a student can learn about a person is otherwise unchanged (no email, phone, payout or wallet data),
-- and the function is still callable by the service role only.

drop function if exists student_directory(uuid, text[], int, text, uuid, uuid);
drop function if exists student_directory(uuid, text[], int, text, uuid, uuid, text, uuid, text[]);

create or replace function student_directory(
  p_student uuid,
  p_terms text[] default '{}',
  p_limit int default 12,
  p_after_name text default null,
  p_after_id uuid default null,
  p_teacher uuid default null,
  p_offer text default null,
  p_subject uuid default null,
  p_activities text[] default null
)
returns table (
  teacher_id uuid,
  sort_name text,
  full_name text,
  avatar_url text,
  specialty text,
  bio text,
  kind text,
  activities jsonb,
  conversation_id uuid,
  can_message boolean,
  subjects jsonb
)
language sql stable security definer set search_path = public as $$
  select p.id,
         lower(p.full_name),
         p.full_name,
         p.avatar_url,
         tp.specialty,
         tp.bio,
         case when pa.n > 0 then 'Coach' else 'Teacher' end,
         coalesce(pa.items, '[]'::jsonb),
         c.id,
         messaging_relationship(p_student, p.id),
         coalesce(ps.items, '[]'::jsonb)
  from profiles p
  join teacher_profiles tp on tp.profile_id = p.id and tp.approved
  left join lateral (
    select count(*) as n,
           jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title) order by x.title, x.id) as items
    from (
      select a.id, a.title
      from activities a
      where a.teacher_id = p.id and a.status = 'published'
      order by a.title, a.id
      limit 6
    ) x
  ) pa on true
  left join lateral (
    select count(*) as n,
           jsonb_agg(jsonb_build_object('id', y.id, 'name', y.name) order by y.name, y.id) as items
    from (
      select s.id, s.name
      from subjects s
      where exists (
        select 1 from lessons l where l.teacher_id = p.id and l.status = 'published' and l.subject_id = s.id
      )
      order by s.name, s.id
      limit 6
    ) y
  ) ps on true
  left join conversations c on c.student_id = p_student and c.teacher_id = p.id
  where p.role = 'teacher'
    and exists (select 1 from profiles st where st.id = p_student and st.role = 'student')
    and age_cleared(p_student)
    and age_cleared(p.id)
    and (p_teacher is null or p.id = p_teacher)
    -- something students can already see
    and (pa.n > 0 or exists (select 1 from lessons l where l.teacher_id = p.id and l.status = 'published'))
    -- "All Teachers" / "All Coaches"
    and (
      p_offer is null
      or (p_offer = 'subjects' and exists (select 1 from lessons l where l.teacher_id = p.id and l.status = 'published'))
      or (p_offer = 'activities' and pa.n > 0)
    )
    -- offers this subject
    and (
      p_subject is null
      or exists (select 1 from lessons l where l.teacher_id = p.id and l.status = 'published' and l.subject_id = p_subject)
    )
    -- offers this activity
    and (
      p_activities is null
      or exists (
        select 1 from activities a
        where a.teacher_id = p.id and a.status = 'published'
          and lower(btrim(a.activity_type)) in (select lower(btrim(w)) from unnest(p_activities) as w)
      )
    )
    -- Search: EVERY typed word must match somewhere in what the student can already see about the person —
    -- their name, specialty, the name of a subject they have a published lesson in, or the title/type of a
    -- published activity (any order, any capitalisation, partial words fine). One row per person, so a
    -- person who matches through several fields still appears once. LIKE wildcards typed by the person
    -- are plain characters.
    and not exists (
      select 1
      from unnest((coalesce(p_terms, '{}'::text[]))[1:5]) as t(term)
      cross join lateral (
        select '%' || replace(replace(replace(t.term, '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat
      ) k
      where t.term <> ''
        and not (
          p.full_name ilike k.pat escape '\'
          or coalesce(tp.specialty, '') ilike k.pat escape '\'
          or exists (
            select 1
            from lessons l join subjects s on s.id = l.subject_id
            where l.teacher_id = p.id and l.status = 'published' and s.name ilike k.pat escape '\'
          )
          or exists (
            select 1
            from activities a
            where a.teacher_id = p.id and a.status = 'published'
              and (a.title ilike k.pat escape '\' or a.activity_type ilike k.pat escape '\')
          )
        )
    )
    and (p_after_name is null or (lower(p.full_name), p.id) > (p_after_name, coalesce(p_after_id, '00000000-0000-0000-0000-000000000000'::uuid)))
  order by lower(p.full_name), p.id
  limit least(greatest(coalesce(p_limit, 12), 1), 51);
$$;

-- Keep "who offers this subject / activity" cheap however many lessons and activities exist.
create index if not exists lessons_published_subject_idx on lessons (subject_id, teacher_id) where status = 'published';
create index if not exists activities_published_type_idx on activities (lower(btrim(activity_type)), teacher_id) where status = 'published';

revoke all on function student_directory(uuid, text[], int, text, uuid, uuid, text, uuid, text[]) from public, anon, authenticated;
grant execute on function student_directory(uuid, text[], int, text, uuid, uuid, text, uuid, text[]) to service_role;

-- ############################################################################
-- ## migrations/0024_subject_education_levels.sql
-- ############################################################################

-- 0024 — School levels for Subjects (Pre-primary → Senior School).
--
-- Additive only: nothing is dropped except the old "subject names must be unique" rule, which is replaced
-- by "unique within a level" so that e.g. Mathematics can exist for Primary, Junior and Senior separately.
-- No subject, lesson or material is deleted or moved; no ids change.
--
-- 1. education_levels: the four current levels (Pre-primary, Primary (CBC), Junior School, Senior School).
-- 2. subjects.level    : which level a subject belongs to. Every existing subject becomes Primary (CBC).
--    subjects.pathway  : Senior School only (Core / STEM / Social Sciences / Arts & Sports Science); optional.
--    subjects.active   : admins hide a subject instead of deleting it.
-- 3. lessons -> subjects is now ON DELETE RESTRICT (it was CASCADE, which deleted every lesson of a deleted
--    subject). A subject that has lessons can no longer be deleted; hide it instead.
-- 4. student_profiles.grade_code: PP1, PP2, G1 … G12, worked out by the database from the existing free-text
--    grade ("Grade 6", "pp2", "class 7" …) on every save. The free-text grade column is unchanged. Anything
--    that cannot be read (e.g. "Form 2") is left empty and the student is asked to choose their grade.
--    A student's level comes from grade_code (education_level_for_grade).
-- 5. Permissions: anyone signed in reads levels and subjects; only admins change them (as before).
--
-- No new subjects are added here: the Junior/Senior (and extra Primary/Pre-primary) subject lists are
-- entered by an admin on Admin -> Subjects once approved.

-- ---------------------------------------------------------------------------------------------------------
-- 1. Levels
-- ---------------------------------------------------------------------------------------------------------
create table if not exists education_levels (
  code text primary key check (code in ('pre_primary', 'primary', 'junior', 'senior')),
  name text not null,
  grades text not null,
  order_index int not null
);

insert into education_levels (code, name, grades, order_index) values
  ('pre_primary', 'Pre-primary',   'PP1–PP2',      1),
  ('primary',     'Primary (CBC)', 'Grades 1–6',   2),
  ('junior',      'Junior School', 'Grades 7–9',   3),
  ('senior',      'Senior School', 'Grades 10–12', 4)
on conflict (code) do nothing;

alter table education_levels enable row level security;
drop policy if exists "education_levels_read_all" on education_levels;
create policy "education_levels_read_all" on education_levels for select using (auth.role() = 'authenticated');
drop policy if exists "education_levels_admin_write" on education_levels;
create policy "education_levels_admin_write" on education_levels for all using (is_admin()) with check (is_admin());

-- ---------------------------------------------------------------------------------------------------------
-- 2. Subjects: level, pathway, active
-- ---------------------------------------------------------------------------------------------------------
alter table subjects add column if not exists level text not null default 'primary' references education_levels(code);
alter table subjects add column if not exists pathway text;
alter table subjects add column if not exists active boolean not null default true;

alter table subjects drop constraint if exists subjects_pathway_check;
alter table subjects add constraint subjects_pathway_check check (
  pathway is null
  or (level = 'senior' and pathway in ('core', 'stem', 'social_sciences', 'arts_sports'))
);

-- Names are unique within a level (was: unique across everything).
alter table subjects drop constraint if exists subjects_name_key;
alter table subjects drop constraint if exists subjects_level_name_key;
alter table subjects add constraint subjects_level_name_key unique (level, name);

create index if not exists subjects_level_order_idx on subjects (level, order_index);

-- ---------------------------------------------------------------------------------------------------------
-- 3. Deleting a subject must never delete its lessons
-- ---------------------------------------------------------------------------------------------------------
alter table lessons drop constraint if exists lessons_subject_id_fkey;
alter table lessons add constraint lessons_subject_id_fkey
  foreign key (subject_id) references subjects(id) on delete restrict;

-- ---------------------------------------------------------------------------------------------------------
-- 4. Student grade -> grade_code -> level
-- ---------------------------------------------------------------------------------------------------------

-- Reads what students typed ("Grade 6", "grade6", "G 7", "Class 4", "Std 5", "PP1", "pp 2", "Pre-primary 1",
-- "10"). Returns PP1, PP2, G1 … G12, or null when it cannot tell (e.g. "Form 2", empty).
create or replace function grade_code_from_text(p_grade text) returns text
language plpgsql immutable as $$
declare
  t text := lower(regexp_replace(coalesce(p_grade, ''), '[^a-zA-Z0-9]+', '', 'g'));
  m text[];
  n int;
begin
  if t = '' then
    return null;
  end if;
  m := regexp_match(t, '^(?:pp|preprimary|preunit)([12])$');
  if m is not null then
    return 'PP' || m[1];
  end if;
  m := regexp_match(t, '^(?:grade|gr|g|class|standard|std)?([0-9]{1,2})$');
  if m is not null then
    n := m[1]::int;
    if n between 1 and 12 then
      return 'G' || n;
    end if;
  end if;
  return null;
end;
$$;

create or replace function education_level_for_grade(p_code text) returns text
language sql immutable as $$
  select case
    when p_code in ('PP1', 'PP2') then 'pre_primary'
    when p_code in ('G1', 'G2', 'G3', 'G4', 'G5', 'G6') then 'primary'
    when p_code in ('G7', 'G8', 'G9') then 'junior'
    when p_code in ('G10', 'G11', 'G12') then 'senior'
    else null
  end
$$;

alter table student_profiles add column if not exists grade_code text;
alter table student_profiles drop constraint if exists student_profiles_grade_code_check;
alter table student_profiles add constraint student_profiles_grade_code_check check (
  grade_code is null
  or grade_code in ('PP1', 'PP2', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9', 'G10', 'G11', 'G12')
);

-- grade_code always follows the free-text grade; it cannot be set to something else directly.
create or replace function student_profiles_set_grade_code() returns trigger
language plpgsql as $$
begin
  new.grade_code := grade_code_from_text(new.grade);
  return new;
end;
$$;

drop trigger if exists trg_student_profiles_grade_code on student_profiles;
create trigger trg_student_profiles_grade_code
  before insert or update on student_profiles
  for each row execute function student_profiles_set_grade_code();

-- Existing students: fill grade_code from what they already typed.
update student_profiles set grade_code = grade_code_from_text(grade)
where grade_code is distinct from grade_code_from_text(grade);

-- ############################################################################
-- ## migrations/0025_approved_starter_subjects.sql
-- ############################################################################

-- 0025 — Approved starter subjects (needs 0024).
--
-- Adds ONLY the 38 subjects approved for now, by school level and (Senior School) pathway. It never deletes,
-- renames or changes an existing subject, lesson or material: a subject that already exists in the same level
-- with the same name is left exactly as it is (on conflict do nothing). Safe to run more than once.
--
-- The 8 existing Primary (CBC) subjects are not touched. Subjects approved for "later" are not added here;
-- admins add them on Admin -> Subjects whenever they are needed.
--
-- Mathematics in Senior School: both Core Mathematics (STEM pathway) and Essential Mathematics (Social Sciences
-- and Arts & Sports Science pathways) are in the catalogue. Nothing here assigns subjects to students.

insert into subjects (name, level, pathway, description, color, order_index) values
  -- Pre-primary (PP1–PP2)
  ('Language Activities',            'pre_primary', null, null, 'cyan',   1),
  ('Mathematical Activities',        'pre_primary', null, null, 'orange', 2),
  ('Creative Activities',            'pre_primary', null, null, 'red',    3),
  ('Environmental Activities',       'pre_primary', null, null, 'blue',   4),
  ('Religious Education Activities', 'pre_primary', null, null, 'cyan',   5),

  -- Primary (CBC), Grades 1–6: two additions after the existing 8 (order 1–8)
  ('Environmental Activities',       'primary', null, 'Grades 1–3.', 'blue', 9),
  ('Islamic Religious Education',    'primary', null, null,          'cyan', 10),

  -- Junior School, Grades 7–9
  ('English',                        'junior', null, null, 'orange', 1),
  ('Kiswahili',                      'junior', null, null, 'red',    2),
  ('Mathematics',                    'junior', null, null, 'cyan',   3),
  ('Integrated Science',             'junior', null, null, 'blue',   4),
  ('Social Studies',                 'junior', null, null, 'cyan',   5),
  ('Pre-Technical Studies',          'junior', null, null, 'orange', 6),
  ('Agriculture and Nutrition',      'junior', null, null, 'red',    7),
  ('Creative Arts and Sports',       'junior', null, null, 'blue',   8),
  ('Christian Religious Education',  'junior', null, null, 'orange', 9),
  ('Islamic Religious Education',    'junior', null, null, 'cyan',   10),

  -- Senior School, Grades 10–12 — Core
  ('English',                        'senior', 'core', null, 'orange', 1),
  ('Kiswahili',                      'senior', 'core', null, 'red',    2),
  ('Core Mathematics',               'senior', 'core', 'For learners in the STEM pathway.', 'cyan', 3),
  ('Essential Mathematics',          'senior', 'core', 'For learners in the Social Sciences and Arts & Sports Science pathways.', 'cyan', 4),
  ('Community Service Learning',     'senior', 'core', null, 'blue',   5),

  -- Senior School — STEM
  ('Biology',                        'senior', 'stem', null, 'cyan',   11),
  ('Chemistry',                      'senior', 'stem', null, 'orange', 12),
  ('Physics',                        'senior', 'stem', null, 'red',    13),
  ('Agriculture',                    'senior', 'stem', null, 'blue',   14),
  ('Computer Studies',               'senior', 'stem', null, 'cyan',   15),

  -- Senior School — Social Sciences
  ('Literature in English',          'senior', 'social_sciences', null, 'orange', 21),
  ('Fasihi ya Kiswahili',            'senior', 'social_sciences', null, 'red',    22),
  ('History and Citizenship',        'senior', 'social_sciences', null, 'blue',   23),
  ('Geography',                      'senior', 'social_sciences', null, 'cyan',   24),
  ('Business Studies',               'senior', 'social_sciences', null, 'orange', 25),
  ('Christian Religious Education',  'senior', 'social_sciences', null, 'red',    26),
  ('Islamic Religious Education',    'senior', 'social_sciences', null, 'blue',   27),

  -- Senior School — Arts & Sports Science
  ('Sports and Recreation',          'senior', 'arts_sports', null, 'cyan',   31),
  ('Music and Dance',                'senior', 'arts_sports', null, 'orange', 32),
  ('Theatre and Film',               'senior', 'arts_sports', null, 'red',    33),
  ('Fine Arts',                      'senior', 'arts_sports', null, 'blue',   34)
on conflict (level, name) do nothing;

-- ############################################################################
-- ## migrations/0026_playgroup_grade.sql
-- ############################################################################

-- 0026 — Playgroup as a grade under Pre-primary.
--
-- 0024 only reads PP1, PP2 and Grades 1–12, so a student whose grade says "Playgroup" got no grade_code
-- (and no level) and was asked to pick one of those instead. This adds Playgroup (grade_code 'PG') as the
-- first Pre-primary grade, before PP1. Nothing else changes:
--   * grade_code_from_text() also reads "Playgroup", "Play group" and "PG"; every other answer is unchanged.
--   * education_level_for_grade('PG') is Pre-primary.
--   * the allowed grade_code values gain 'PG'.
--   * Pre-primary's grade range reads "Playgroup–PP2" (only if it still has 0024's text).
--   * Existing students whose grade says Playgroup get grade_code 'PG'. The grade text itself is unchanged.
-- Safe to run again.

create or replace function grade_code_from_text(p_grade text) returns text
language plpgsql immutable as $$
declare
  t text := lower(regexp_replace(coalesce(p_grade, ''), '[^a-zA-Z0-9]+', '', 'g'));
  m text[];
  n int;
begin
  if t = '' then
    return null;
  end if;
  if t in ('playgroup', 'pg') then
    return 'PG';
  end if;
  m := regexp_match(t, '^(?:pp|preprimary|preunit)([12])$');
  if m is not null then
    return 'PP' || m[1];
  end if;
  m := regexp_match(t, '^(?:grade|gr|g|class|standard|std)?([0-9]{1,2})$');
  if m is not null then
    n := m[1]::int;
    if n between 1 and 12 then
      return 'G' || n;
    end if;
  end if;
  return null;
end;
$$;

create or replace function education_level_for_grade(p_code text) returns text
language sql immutable as $$
  select case
    when p_code in ('PG', 'PP1', 'PP2') then 'pre_primary'
    when p_code in ('G1', 'G2', 'G3', 'G4', 'G5', 'G6') then 'primary'
    when p_code in ('G7', 'G8', 'G9') then 'junior'
    when p_code in ('G10', 'G11', 'G12') then 'senior'
    else null
  end
$$;

alter table student_profiles drop constraint if exists student_profiles_grade_code_check;
alter table student_profiles add constraint student_profiles_grade_code_check check (
  grade_code is null
  or grade_code in ('PG', 'PP1', 'PP2', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9', 'G10', 'G11', 'G12')
);

update education_levels set grades = 'Playgroup–PP2' where code = 'pre_primary' and grades = 'PP1–PP2';

-- Existing students: read their grade again with the new rule (only rows whose answer changes).
update student_profiles set grade_code = grade_code_from_text(grade)
where grade_code is distinct from grade_code_from_text(grade);

-- ############################################################################
-- ## migrations/0027_stk_reconciliation_sweep.sql
-- ############################################################################

-- ------------------------------------------------------------------
-- STK reconciliation sweep: a dedicated claim/lease pair on
-- payment_transactions, mirroring 0017_b2c_reconciliation.sql's
-- withdrawal_requests.reconciliation_claimed_at design, so the
-- automatic sweep and the existing on-demand student query route
-- (both of which call reconcilePendingPayment()) can never both act
-- on the same stale STK payment at once.
--
-- Unlike the withdrawal claim, this one is identified by an opaque
-- UUID fencing token rather than by its claimed_at timestamp, so that
-- releasing a claim can never depend on exact microsecond-precision
-- round-tripping of a timestamp through JavaScript (which would be
-- lossy via `Date`). The token has no such failure mode: release only
-- ever succeeds if the exact token it is given still matches the row,
-- so an older/slower process can never release a different, newer
-- process's live claim.
--
-- last_queried_at and query_attempts (0013) are completely untouched
-- by any of this — they keep meaning exactly what they already mean:
-- "a Daraja query actually ran" and "how many times it has run".
-- ------------------------------------------------------------------

alter table payment_transactions
  add column reconciliation_claimed_at timestamptz,
  add column reconciliation_claim_token uuid;

-- ------------------------------------------------------------
-- Claim: one guarded UPDATE, atomic against concurrent callers. Only a
-- payment that is still pending/expired, and either never claimed or
-- whose previous claim's lease has expired, can be claimed. Returns
-- the fresh token on success, or NULL if nothing was claimed (already
-- held by a live, unexpired claim, or the row is no longer open).
--
-- p_lease_minutes must be a positive number of minutes — this is a
-- caller-configuration error, not a normal "not claimed" outcome, so
-- it raises rather than silently returning NULL. The application
-- layer treats a raised exception here as a claim failure and fails
-- closed (never calls Daraja), exactly as it does for any other
-- unexpected claim-RPC error.
-- ------------------------------------------------------------

create or replace function claim_payment_for_reconciliation(p_payment_id uuid, p_lease_minutes int)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_token uuid := gen_random_uuid();
begin
  if p_lease_minutes is null or p_lease_minutes <= 0 then
    raise exception 'p_lease_minutes must be a positive number of minutes, got %', p_lease_minutes;
  end if;

  update payment_transactions
    set reconciliation_claimed_at = now(), reconciliation_claim_token = v_token
    where id = p_payment_id
      and status in ('pending', 'expired')
      and (reconciliation_claimed_at is null or reconciliation_claimed_at < now() - make_interval(mins => p_lease_minutes));

  if found then
    return v_token;
  end if;
  return null;
end;
$$;

-- ------------------------------------------------------------
-- Release: clears a claim only if the token given still matches the
-- one currently stored — i.e. only the process that is actually
-- holding this exact claim can release it. A token that no longer
-- matches (because the lease already expired and a different process
-- re-claimed the row in the meantime) means this call simply does
-- nothing and returns false; it can never clear someone else's live
-- claim. Safe to call even after the lease has already expired on its
-- own — it is a pure cleanup convenience, never required for
-- correctness (the claim function's own lease-expiry check is what
-- actually guarantees recovery after a crash).
-- ------------------------------------------------------------

create or replace function release_payment_reconciliation_claim(p_payment_id uuid, p_claim_token uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update payment_transactions
    set reconciliation_claimed_at = null, reconciliation_claim_token = null
    where id = p_payment_id
      and reconciliation_claim_token = p_claim_token;
  return found;
end;
$$;

revoke all on function claim_payment_for_reconciliation(uuid, int) from public, anon, authenticated;
revoke all on function release_payment_reconciliation_claim(uuid, uuid) from public, anon, authenticated;
grant execute on function claim_payment_for_reconciliation(uuid, int) to service_role;
grant execute on function release_payment_reconciliation_claim(uuid, uuid) to service_role;

-- ############################################################################
-- ## migrations/0028_hide_profile_phone.sql
-- ############################################################################

-- Modern Talent Hub — hide profile phone numbers from browsers (privacy fix).
-- Run AFTER the matching app release is live: the older app reads every column of a person's own profile
-- ("select *") and would treat everyone as signed out once this is applied. Safe to run more than once.
--
-- The policy "profiles_select_public_teacher" (0001) lets anyone, signed in or not, read every coach's
-- profiles ROW. Row level security cannot hide one COLUMN, so it also handed out the coach's phone number.
-- As in 0015 (payer phones), the fix is column-level privileges: everything except phone stays readable.
--
-- After this migration:
--   * No browser session (visitor, student, coach or admin) can select profiles.phone, filter on it, or
--     use "select *". Every other column stays readable exactly as before, limited to the same rows.
--   * People can still SAVE their own phone number: update privileges and policies are not touched.
--   * The server (service role) is unchanged. It shows a person their own number in Settings, and shows
--     coaches' numbers to administrators, after checking who is asking (lib/profile-phone.ts).
--   * No data is changed or deleted, and no policy is changed.
--
-- Fail-closed note: a column added to profiles later is NOT readable by browsers until it is added to the
-- grant below and to PROFILE_VISIBLE_COLUMNS (lib/profile-columns.ts).
--
-- To undo: grant select on profiles to anon, authenticated;

revoke select on profiles from anon, authenticated;
grant select (id, role, full_name, avatar_url, created_at, updated_at) on profiles to anon, authenticated;

-- ############################################################################
-- ## migrations/0029_progress_and_term_reports.sql
-- ############################################################################

-- Modern Talent Hub — student progress notes and term assessment reports.
-- Run after 0028_hide_profile_phone.sql. Run this file ONCE. Adds NEW objects only; nothing existing is changed.
--
-- Two tables:
--   progress_entries  a coach's dated note about one student in one activity, with an optional rating
--   term_reports      the official "Student Assessment Report Form": one per student, activity, year and term
--
-- Who may do what (all of it enforced here, not only in the app):
--   * The coach–student link is the EXISTING one: an active subscription to the coach's own activity
--     (messaging_active_subscription, 0011). There is no second list of "a coach's students".
--   * A coach writes only for such a student, while the coach is approved and both are age-cleared.
--   * A coach reads only what they wrote. When the enrolment ends it becomes read-only (the same rule as
--     messages). A coach who is no longer approved reads nothing.
--   * A student reads their own progress notes and their own PUBLISHED reports, never a draft.
--   * An administrator reads everything and changes nothing.
--   * Browsers can never write: no insert/update/delete policy or grant exists. Writes go through the
--     functions below, which only the server (service role) can run.
--
-- Failures are raised as "progress:<reason>" (see lib/progress/rules.ts for the words people see).

-- ------------------------------------------------------------
-- Tables
-- ------------------------------------------------------------

-- activity_id / teacher_id become null if the activity or the coach's account is deleted: the student
-- keeps their record (as with published lessons). activity_title is a copy, so it still reads properly.
create table progress_entries (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references profiles(id) on delete cascade,
  activity_id uuid references activities(id) on delete set null,
  teacher_id uuid references profiles(id) on delete set null,
  activity_title text not null,
  entry_date date not null,
  skill text check (char_length(skill) between 1 and 60),
  level text check (level in ('beyond', 'meeting', 'approaching', 'below')),
  note text not null check (char_length(note) between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_progress_entries_student on progress_entries (student_id, entry_date desc);
create index idx_progress_entries_teacher on progress_entries (teacher_id, entry_date desc);
create index idx_progress_entries_activity on progress_entries (activity_id);

create trigger trg_progress_entries_updated_at
  before update on progress_entries
  for each row execute function set_updated_at();

create table term_reports (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references profiles(id) on delete cascade,
  activity_id uuid references activities(id) on delete set null,
  teacher_id uuid references profiles(id) on delete set null,
  year int not null check (year between 2020 and 2100),
  term smallint not null check (term between 1 and 3),
  status text not null default 'draft' check (status in ('draft', 'published')),
  -- As they were when the report was written.
  activity_title text not null,
  school_name text,
  activity_level text check (char_length(activity_level) <= 60),
  report_date date not null,
  -- "Areas of Achievement": [{"skill": "Stance", "level": "meeting"}, ...] in the coach's order.
  -- level is null only while the report is a draft.
  ratings jsonb not null default '[]'::jsonb check (jsonb_typeof(ratings) = 'array'),
  remarks text not null default '' check (char_length(remarks) <= 2000),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, activity_id, year, term),
  check ((status = 'published') = (published_at is not null))
);
create index idx_term_reports_teacher on term_reports (teacher_id, year desc, term desc);
create index idx_term_reports_activity on term_reports (activity_id);
create index idx_term_reports_period on term_reports (year desc, term desc);

create trigger trg_term_reports_updated_at
  before update on term_reports
  for each row execute function set_updated_at();

-- ------------------------------------------------------------
-- Reading
-- ------------------------------------------------------------

-- May the CALLER read this row as its student or its coach? Takes the row's id, never a person's, so it
-- reveals nothing about anyone else. If a guardian withdraws approval, neither side can read it.
create or replace function caller_can_read_progress_entry(p_entry uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from progress_entries e
    where e.id = p_entry
      and age_cleared(e.student_id)
      and (
        e.student_id = auth.uid()
        or (
          e.teacher_id = auth.uid()
          and age_cleared(e.teacher_id)
          and exists (select 1 from teacher_profiles tp where tp.profile_id = e.teacher_id and tp.approved)
        )
      )
  );
$$;

create or replace function caller_can_read_term_report(p_report uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from term_reports r
    where r.id = p_report
      and age_cleared(r.student_id)
      and (
        (r.student_id = auth.uid() and r.status = 'published')
        or (
          r.teacher_id = auth.uid()
          and age_cleared(r.teacher_id)
          and exists (select 1 from teacher_profiles tp where tp.profile_id = r.teacher_id and tp.approved)
        )
      )
  );
$$;

alter table progress_entries enable row level security;
alter table term_reports enable row level security;

create policy "progress_entries_read" on progress_entries for select
  using (is_admin() or ((student_id = auth.uid() or teacher_id = auth.uid()) and caller_can_read_progress_entry(id)));

create policy "term_reports_read" on term_reports for select
  using (is_admin() or ((student_id = auth.uid() or teacher_id = auth.uid()) and caller_can_read_term_report(id)));

-- (No insert, update or delete policy on purpose.)
revoke all on progress_entries, term_reports from anon, authenticated;
grant select on progress_entries, term_reports to authenticated;

-- ------------------------------------------------------------
-- Writing (server only)
-- ------------------------------------------------------------

-- May this coach record progress for this student in this activity right now?
create or replace function progress_can_record(p_teacher uuid, p_student uuid, p_activity uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select p_activity is not null
     and exists (select 1 from profiles where id = p_teacher and role = 'teacher')
     and exists (select 1 from profiles where id = p_student and role = 'student')
     and exists (select 1 from teacher_profiles where profile_id = p_teacher and approved)
     and age_cleared(p_teacher)
     and age_cleared(p_student)
     and messaging_active_subscription(p_student, p_teacher, p_activity);
$$;

-- The coach's current students, one row per enrolment. Coaches cannot read student profiles, so this hands
-- back only what the report form needs: the name and the school. Never a phone number, age or grade.
create or replace function progress_roster(p_teacher uuid)
returns table (
  student_id uuid,
  student_name text,
  school_name text,
  activity_id uuid,
  activity_title text,
  activity_type text,
  activity_level text
)
language sql stable security definer set search_path = public as $$
  select s.student_id, p.full_name, sp.school_name, a.id, a.title, a.activity_type, a.level
  from subscriptions s
  join activities a on a.id = s.activity_id
  join profiles p on p.id = s.student_id
  left join student_profiles sp on sp.profile_id = s.student_id
  where s.teacher_id = p_teacher
    and progress_can_record(p_teacher, s.student_id, s.activity_id)
  order by lower(p.full_name), lower(a.title), s.student_id, a.id;
$$;

-- Adds a progress note, or changes one the same coach wrote (p_entry). Returns its id.
create or replace function save_progress_entry(
  p_teacher uuid,
  p_student uuid,
  p_activity uuid,
  p_entry uuid,
  p_date date,
  p_skill text,
  p_level text,
  p_note text
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_skill text := nullif(btrim(coalesce(p_skill, '')), '');
  v_note text := btrim(coalesce(p_note, ''));
begin
  if not progress_can_record(p_teacher, p_student, p_activity) then
    raise exception 'progress:not_allowed';
  end if;
  if v_note = '' then raise exception 'progress:note_empty'; end if;
  if char_length(v_note) > 1000 then raise exception 'progress:note_too_long'; end if;
  if char_length(v_skill) > 60 then raise exception 'progress:skill_too_long'; end if;
  if p_level is not null and p_level not in ('beyond', 'meeting', 'approaching', 'below') then
    raise exception 'progress:bad_level';
  end if;
  if p_date is null or p_date > (now() at time zone 'Africa/Nairobi')::date or p_date < date '2020-01-01' then
    raise exception 'progress:bad_date';
  end if;

  if p_entry is null then
    insert into progress_entries (student_id, activity_id, teacher_id, activity_title, entry_date, skill, level, note)
    select p_student, a.id, p_teacher, a.title, p_date, v_skill, p_level, v_note
    from activities a where a.id = p_activity
    returning id into v_id;
  else
    update progress_entries
       set entry_date = p_date, skill = v_skill, level = p_level, note = v_note
     where id = p_entry and teacher_id = p_teacher and student_id = p_student and activity_id = p_activity
    returning id into v_id;
    if v_id is null then raise exception 'progress:not_found'; end if;
  end if;
  return v_id;
end;
$$;

-- Deletes a progress note the same coach wrote, while the student is still enrolled with them.
create or replace function delete_progress_entry(p_teacher uuid, p_entry uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_row progress_entries%rowtype;
begin
  select * into v_row from progress_entries where id = p_entry and teacher_id = p_teacher;
  if not found then raise exception 'progress:not_found'; end if;
  if not progress_can_record(p_teacher, v_row.student_id, v_row.activity_id) then
    raise exception 'progress:not_allowed';
  end if;
  delete from progress_entries where id = p_entry;
end;
$$;

-- Creates or updates the DRAFT report for this student, activity, year and term. Returns its id.
-- A published report has to be reopened first, so what a student is reading never changes under them.
create or replace function save_term_report(
  p_teacher uuid,
  p_student uuid,
  p_activity uuid,
  p_year int,
  p_term int,
  p_level text,
  p_report_date date,
  p_ratings jsonb,
  p_remarks text
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_today date := (now() at time zone 'Africa/Nairobi')::date;
  v_level text := nullif(btrim(coalesce(p_level, '')), '');
  v_remarks text := btrim(coalesce(p_remarks, ''));
  v_ratings jsonb := '[]'::jsonb;
  v_seen text[] := '{}';
  v_item jsonb;
  v_skill text;
  v_item_level text;
begin
  if not progress_can_record(p_teacher, p_student, p_activity) then
    raise exception 'progress:not_allowed';
  end if;
  if p_term is null or p_term not between 1 and 3
     or p_year is null or p_year not between extract(year from v_today)::int - 1 and extract(year from v_today)::int then
    raise exception 'progress:bad_term';
  end if;
  if p_report_date is null or p_report_date > v_today or p_report_date < make_date(p_year, 1, 1) then
    raise exception 'progress:bad_date';
  end if;
  if char_length(v_level) > 60 then raise exception 'progress:activity_level_too_long'; end if;
  if char_length(v_remarks) > 2000 then raise exception 'progress:remarks_too_long'; end if;

  if p_ratings is null or jsonb_typeof(p_ratings) <> 'array' then raise exception 'progress:bad_ratings'; end if;
  if jsonb_array_length(p_ratings) > 12 then raise exception 'progress:too_many_skills'; end if;
  for v_item in select value from jsonb_array_elements(p_ratings) loop
    if jsonb_typeof(v_item) <> 'object' then raise exception 'progress:bad_ratings'; end if;
    v_skill := btrim(coalesce(v_item ->> 'skill', ''));
    v_item_level := v_item ->> 'level';
    if v_skill = '' then raise exception 'progress:skill_empty'; end if;
    if char_length(v_skill) > 60 then raise exception 'progress:skill_too_long'; end if;
    if v_item_level is not null and v_item_level not in ('beyond', 'meeting', 'approaching', 'below') then
      raise exception 'progress:bad_level';
    end if;
    if lower(v_skill) = any (v_seen) then raise exception 'progress:skill_repeated'; end if;
    v_seen := v_seen || lower(v_skill);
    v_ratings := v_ratings || jsonb_build_array(jsonb_build_object('skill', v_skill, 'level', v_item_level));
  end loop;

  insert into term_reports as r
    (student_id, activity_id, teacher_id, year, term, activity_title, school_name, activity_level, report_date, ratings, remarks)
  select p_student, a.id, p_teacher, p_year, p_term, a.title, nullif(btrim(coalesce(sp.school_name, '')), ''),
         v_level, p_report_date, v_ratings, v_remarks
  from activities a
  left join student_profiles sp on sp.profile_id = p_student
  where a.id = p_activity
  on conflict (student_id, activity_id, year, term) do update
    set activity_title = excluded.activity_title, school_name = excluded.school_name,
        activity_level = excluded.activity_level, report_date = excluded.report_date,
        ratings = excluded.ratings, remarks = excluded.remarks
    where r.status = 'draft' and r.teacher_id = p_teacher
  returning r.id into v_id;

  if v_id is null then raise exception 'progress:already_published'; end if;
  return v_id;
end;
$$;

-- Publishes a report (the student can read it) or reopens it for correction (the student no longer can).
create or replace function set_term_report_published(p_teacher uuid, p_report uuid, p_published boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_row term_reports%rowtype;
begin
  select * into v_row from term_reports where id = p_report and teacher_id = p_teacher for update;
  if not found then raise exception 'progress:not_found'; end if;
  if not progress_can_record(p_teacher, v_row.student_id, v_row.activity_id) then
    raise exception 'progress:not_allowed';
  end if;

  if p_published is true then
    if v_row.status = 'published' then return; end if;
    if jsonb_array_length(v_row.ratings) = 0
       or exists (select 1 from jsonb_array_elements(v_row.ratings) x where x.value ->> 'level' is null) then
      raise exception 'progress:incomplete';
    end if;
    update term_reports set status = 'published', published_at = now() where id = p_report;
  else
    update term_reports set status = 'draft', published_at = null where id = p_report;
  end if;
end;
$$;

-- Deletes a report that is still a draft.
create or replace function delete_term_report_draft(p_teacher uuid, p_report uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_row term_reports%rowtype;
begin
  select * into v_row from term_reports where id = p_report and teacher_id = p_teacher for update;
  if not found then raise exception 'progress:not_found'; end if;
  if not progress_can_record(p_teacher, v_row.student_id, v_row.activity_id) then
    raise exception 'progress:not_allowed';
  end if;
  if v_row.status = 'published' then raise exception 'progress:already_published'; end if;
  delete from term_reports where id = p_report;
end;
$$;

-- Account deletion, both paths (the "scrub" path keeps the profile row, so nothing would cascade).
--   A student's notes and reports are all deleted. A coach's drafts are deleted; the notes and published
--   reports they gave stay with the student, no longer linked to the coach.
create or replace function delete_user_progress(p_user uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from progress_entries where student_id = p_user;
  delete from term_reports where student_id = p_user or (teacher_id = p_user and status = 'draft');
  update progress_entries set teacher_id = null where teacher_id = p_user;
  update term_reports set teacher_id = null where teacher_id = p_user;
end;
$$;

-- ------------------------------------------------------------
-- Who may run what
-- ------------------------------------------------------------

revoke all on function caller_can_read_progress_entry(uuid) from public, anon;
revoke all on function caller_can_read_term_report(uuid) from public, anon;
grant execute on function caller_can_read_progress_entry(uuid) to authenticated, service_role;
grant execute on function caller_can_read_term_report(uuid) to authenticated, service_role;

revoke all on function progress_can_record(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function progress_roster(uuid) from public, anon, authenticated;
revoke all on function save_progress_entry(uuid, uuid, uuid, uuid, date, text, text, text) from public, anon, authenticated;
revoke all on function delete_progress_entry(uuid, uuid) from public, anon, authenticated;
revoke all on function save_term_report(uuid, uuid, uuid, int, int, text, date, jsonb, text) from public, anon, authenticated;
revoke all on function set_term_report_published(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function delete_term_report_draft(uuid, uuid) from public, anon, authenticated;
revoke all on function delete_user_progress(uuid) from public, anon, authenticated;

grant execute on function progress_can_record(uuid, uuid, uuid) to service_role;
grant execute on function progress_roster(uuid) to service_role;
grant execute on function save_progress_entry(uuid, uuid, uuid, uuid, date, text, text, text) to service_role;
grant execute on function delete_progress_entry(uuid, uuid) to service_role;
grant execute on function save_term_report(uuid, uuid, uuid, int, int, text, date, jsonb, text) to service_role;
grant execute on function set_term_report_published(uuid, uuid, boolean) to service_role;
grant execute on function delete_term_report_draft(uuid, uuid) to service_role;
grant execute on function delete_user_progress(uuid) to service_role;

-- ############################################################################
-- ## migrations/0030_guard_submission_grades.sql
-- ############################################################################

-- Modern Talent Hub — students can't mark their own assignments.
-- Run after 0028_hide_profile_phone.sql (it does not depend on 0029). Safe to run more than once. Changes no data.
--
-- The gap: the student policies on assignment_submissions (0001) check WHOSE row it is, not which columns are
-- filled in. With their own login, and skipping the website, a student could hand in work that already carried
-- a grade, or add feedback and a "marked on" date to work that hadn't been marked.
--
-- The rule, for every call made with a visitor's or user's key:
--   * new work always arrives unmarked;
--   * grade, feedback and graded_at can be changed only by the teacher of that lesson, and never by the
--     student whose work it is;
--   * a submission can't be moved to another student or another assignment (which would move its grade).
--
-- As with guard_profile_role (0004) and guard_teacher_privileged_columns (0012), the service role, the SQL
-- Editor and the database's own actions are unaffected. Who can see or reach a row is still decided by the
-- existing policies, which are unchanged.

create or replace function guard_submission_grades()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') not in ('anon', 'authenticated') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.grade is not null or new.feedback is not null or new.graded_at is not null then
      raise exception 'Only the teacher of this lesson can mark an assignment.';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
     or new.student_id is distinct from old.student_id
     or new.assignment_id is distinct from old.assignment_id then
    raise exception 'A submission cannot be moved to another student or assignment.';
  end if;

  if (new.grade is distinct from old.grade
      or new.feedback is distinct from old.feedback
      or new.graded_at is distinct from old.graded_at)
     and (
       old.student_id = auth.uid()
       or not exists (
         select 1 from assignments a join lessons l on l.id = a.lesson_id
         where a.id = old.assignment_id and l.teacher_id = auth.uid()
       )
     ) then
    raise exception 'Only the teacher of this lesson can mark an assignment.';
  end if;

  return new;
end;
$$;

-- Only the trigger uses it.
revoke all on function guard_submission_grades() from public, anon, authenticated;

drop trigger if exists trg_guard_submission_grades on assignment_submissions;
create trigger trg_guard_submission_grades
  before insert or update on assignment_submissions
  for each row execute function guard_submission_grades();

-- ############################################################################
-- ## migrations/0031_guard_paid_enrolments.sql
-- ############################################################################

-- Modern Talent Hub — a priced activity can only be joined by paying for it.
-- Run after 0013_payment_state_machine_and_ledger.sql. Safe to run more than once. Changes no data.
--
-- The gap: while payments were switched off, the website enrolled students in priced activities for free, and
-- those enrolments stayed active after payments were switched back on. The website no longer does this; this
-- rule makes the database refuse it too, whichever website or key makes the request.
--
-- The rule, for activities priced above 0 (activities priced at 0 are unaffected, and so is the payments switch):
--   * an enrolment becomes 'active', or gets more time, only while its own payment is being completed;
--   * and, for every activity, an enrolment can't be moved to another student or activity, and an active one can't
--     be put back to waiting for payment (it can still be cancelled).
--
-- How it knows a payment is being completed. handle_transaction_completed (0013) credits both wallets, then
-- activates the enrolment, and only then is the payment stored as 'completed'. So at that moment, and at no other:
--   * the ledger holds this payment's credits, for the full amount. Nobody else can write them: the browser and
--     the server key may only read the ledger, and payment_state_machine has already required a verified result
--     (M-Pesa result 0, how it was confirmed and, for a callback, the receipt and the exact amount); and
--   * the payment itself is not yet stored as 'completed'. Afterwards it is, so a payment works once: an old one
--     can't reactivate a cancelled enrolment.
-- Being inside some trigger, or a payment merely existing, proves nothing and is not looked at.
-- An 'expired' payment counts because M-Pesa can confirm one late; it needs the same verified result and credits.
--
-- That proof is only as good as the ledger, so part 2 closes the ways a database role other than the owner could
-- get the owner's functions to write to it. None is reachable through the website or Supabase's API, which can't
-- run SQL like this; the app uses none of it.
--
-- Existing enrolments, payments, ledger entries and wallets are not changed, and raising an activity's price later
-- does not affect the students already in it. Unlike the guards in 0004, 0012 and 0030, this applies to the service
-- role and the SQL Editor as well, because the website enrols students with the service role.

-- ------------------------------------------------------------
-- 1. The rule
-- ------------------------------------------------------------

create or replace function public.guard_paid_enrolments()
returns trigger
language plpgsql security definer
-- Empty, with every table named in full, so a temporary table can't stand in for a real one.
set search_path = '' as $$
begin
  if tg_op = 'UPDATE'
     and (new.student_id is distinct from old.student_id or new.activity_id is distinct from old.activity_id) then
    raise exception 'An enrolment cannot be moved to another student or activity.';
  end if;

  if tg_op = 'UPDATE' and old.status = 'active' and new.status = 'pending_payment' then
    raise exception 'An active enrolment cannot be put back to waiting for payment.';
  end if;

  if new.status is distinct from 'active' then
    return new;
  end if;

  -- Already active and not given more time (an empty end date means no end).
  if tg_op = 'UPDATE'
     and old.status = 'active'
     and (old.current_period_end is null or new.current_period_end <= old.current_period_end) then
    return new;
  end if;

  if not exists (select 1 from public.activities a where a.id = new.activity_id and a.price > 0) then
    return new;
  end if;

  if exists (
    select 1
    from public.payment_transactions p
    where p.subscription_id = new.id
      and p.student_id = new.student_id
      and p.status in ('pending', 'expired')
      and p.expected_amount = (
        select sum(l.amount)
        from public.wallet_ledger l
        where l.payment_transaction_id = p.id and l.entry_type = 'payment_credit'
      )
  ) then
    return new;
  end if;

  raise exception 'This activity must be paid for before joining.';
end;
$$;


drop trigger if exists trg_guard_paid_enrolments on public.subscriptions;
create trigger trg_guard_paid_enrolments
  before insert or update on public.subscriptions
  for each row execute function public.guard_paid_enrolments();

-- ------------------------------------------------------------
-- 2. Keep the ledger trustworthy
-- ------------------------------------------------------------

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as name,
           p.prorettype = 'trigger'::regtype as is_trigger,
           coalesce('search_path=public' = any (p.proconfig), false) as trusts_temp
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prokind = 'f'
      and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
  loop
    -- A trigger function could be attached to someone's own table, skipping the checks on the real one: the
    -- completion function would then credit and enrol unverified. Existing triggers don't need this permission.
    if f.is_trigger then
      execute format('revoke all on function %s from public, anon, authenticated, service_role', f.name);
    end if;
    -- Unless named last, temporary tables are searched first, so one could stand in for a real table.
    if f.trusts_temp then
      execute format('alter function %s set search_path = public, pg_temp', f.name);
    end if;
  end loop;
end $$;

-- A trigger added to a real table would run with the owner's rights whenever an owner's function writes there.
revoke trigger on all tables in schema public from anon, authenticated, service_role;
alter default privileges in schema public revoke trigger on tables from anon, authenticated, service_role;

-- ############################################################################
-- ## migrations/0032_payment_review_and_recovery.sql
-- ############################################################################

-- Modern Talent Hub — finishing the incoming M-Pesa journey: recovery, admin review and alerts.
-- Run after 0031_guard_paid_enrolments.sql and BEFORE the website release that uses it. Safe to run more than once.
-- Changes no existing payment, enrolment, wallet or ledger entry.
--
-- What it adds:
--   1. Why a payment is waiting for a person (review_reason) and since when, and when a prompt was requested.
--   2. A few more legal moves for a payment, each needing evidence:
--        failed  -> review      M-Pesa reported success after reporting failure (money may have moved)
--        expired -> review      a late result that doesn't add up
--        review  -> completed / failed
--            * by an administrator, through the functions in part 4 and only with their decision on record; or
--            * by M-Pesa's own late answer, when the payment was only in review because no answer had come.
--      Everything else stays as 0013 made it. A completed payment is still final; the one thing it may gain is a
--      receipt, when M-Pesa confirmed it through a status check (which carries none) and the callback came later.
--   3. payment_review_events: an append-only record of who decided what, and why.
--   4. admin_resolve_payment / admin_resolve_callback: the only way for a person to close a payment or a
--      confirmation that matched no payment. Server only.
--   5. payment_attention_items(): everything waiting for a person, for the admin screen and the alert emails.

-- ------------------------------------------------------------
-- 1. Columns
-- ------------------------------------------------------------

alter table payment_transactions
  add column if not exists prompt_requested_at timestamptz, -- when we asked Safaricom to prompt the payer
  add column if not exists review_reason text,
  add column if not exists review_opened_at timestamptz;

alter table payment_transactions drop constraint if exists payment_transactions_confirmed_via_valid;
alter table payment_transactions add constraint payment_transactions_confirmed_via_valid
  check (confirmed_via is null or confirmed_via in ('callback', 'query', 'admin'));

alter table payment_transactions drop constraint if exists payment_transactions_review_reason_valid;
alter table payment_transactions add constraint payment_transactions_review_reason_valid check (
  review_reason is null or review_reason in (
    'amount_mismatch',       -- M-Pesa reported a different amount
    'phone_mismatch',        -- M-Pesa reported a different payer
    'paid_after_failure',    -- success reported after failure
    'double_payment',        -- paid again while already enrolled by another payment
    'no_result',             -- prompt sent, but M-Pesa never gave a final answer
    'prompt_unconfirmed',    -- we don't know whether the prompt was ever sent
    'unmatched_callback',    -- an administrator linked a confirmation to this payment
    'other'
  )
);

-- In these two, nothing suspicious happened; we only never heard back. M-Pesa's late answer may still settle them.
create or replace function payment_review_is_unanswered(p_reason text)
returns boolean language sql immutable set search_path = public, pg_temp as
$$ select coalesce(p_reason in ('no_result', 'prompt_unconfirmed'), false) $$;

-- ------------------------------------------------------------
-- 2. The record of decisions
-- ------------------------------------------------------------

create table if not exists payment_review_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  payment_transaction_id uuid references payment_transactions(id) on delete restrict,
  callback_id bigint references mpesa_callbacks(id) on delete restrict,
  admin_id uuid not null references profiles(id) on delete restrict,
  decision text not null check (decision in (
    'approved',   -- the money was received: complete the payment
    'not_paid',   -- no money was received
    'refunded',   -- money was received and has been returned
    'dismissed'   -- a confirmation that isn't a student payment
  )),
  reason text not null check (length(trim(reason)) >= 10),
  receipt text,
  constraint payment_review_events_about_something check (payment_transaction_id is not null or callback_id is not null)
);
create index if not exists payment_review_events_payment_idx on payment_review_events (payment_transaction_id);
-- A confirmation is dealt with once.
create unique index if not exists payment_review_events_callback_key on payment_review_events (callback_id) where callback_id is not null;

drop trigger if exists trg_payment_review_events_append_only on payment_review_events;
create trigger trg_payment_review_events_append_only
  before update or delete on payment_review_events
  for each row execute function reject_append_only_change();
drop trigger if exists trg_payment_review_events_no_truncate on payment_review_events;
create trigger trg_payment_review_events_no_truncate
  before truncate on payment_review_events
  for each statement execute function reject_append_only_change();

-- Which waiting items an alert email has already gone out for.
create table if not exists payment_alerts_sent (
  item_key text primary key,
  sent_at timestamptz not null default now()
);

alter table payment_review_events enable row level security;
alter table payment_alerts_sent enable row level security;
-- No browser reads either; the server can't write a decision itself, only through the functions below.
revoke all on payment_review_events, payment_alerts_sent from anon, authenticated, service_role;
grant select on payment_review_events to service_role;
grant select, insert, delete on payment_alerts_sent to service_role;

-- ------------------------------------------------------------
-- 3. The payment state machine (0013), with the moves above
-- ------------------------------------------------------------

create or replace function payment_state_machine()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  v_unanswered boolean := old.status = 'review' and payment_review_is_unanswered(old.review_reason);
  v_receipt_columns text[] := array['provider_reference', 'callback_amount', 'callback_phone', 'callback_received_at'];
begin
  -- Who paid whom, for what, and how much, is fixed at creation — in every status.
  if new.student_id is distinct from old.student_id
     or new.teacher_id is distinct from old.teacher_id
     or new.subscription_id is distinct from old.subscription_id
     or new.amount is distinct from old.amount
     or new.expected_amount is distinct from old.expected_amount
     or new.currency is distinct from old.currency
     or new.provider is distinct from old.provider
     or new.created_at is distinct from old.created_at then
    raise exception 'A payment''s amount and parties cannot be changed after it is created.';
  end if;

  -- A completed payment is final. Re-sending the very same values is a harmless no-op (a replayed callback);
  -- anything that would change it is refused, except adding the receipt that a status check couldn't give us.
  if old.status = 'completed' then
    if new is distinct from old then
      if old.confirmed_via = 'query' and coalesce(old.provider_reference, '') = ''
         and coalesce(new.provider_reference, '') <> ''
         and new.callback_amount = old.expected_amount
         and (to_jsonb(new) - v_receipt_columns) = (to_jsonb(old) - v_receipt_columns) then
        return new;
      end if;
      raise exception 'A completed payment is immutable and cannot be changed (attempted: % -> %).', old.status, new.status;
    end if;
    return new;
  end if;

  -- Failed and cancelled are final too, unless M-Pesa later reports that a failed one was paid.
  if old.status in ('failed', 'cancelled')
     and not (old.status = 'failed' and new.status = 'review'
              and new.review_reason is not distinct from 'paid_after_failure' and new.result_code is not distinct from 0) then
    if new is distinct from old then
      raise exception 'A % payment is final and cannot be changed.', old.status;
    end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    if old.status = 'review' then
      if not (
        -- M-Pesa's own late answer.
        (v_unanswered and new.status = 'completed' and new.confirmed_via in ('callback', 'query'))
        or (v_unanswered and new.status = 'failed' and new.result_code <> 0)
        -- An administrator's decision, on record since this review opened (only part 4 can write one).
        or exists (
          select 1 from payment_review_events e
          where e.payment_transaction_id = new.id
            and e.created_at >= old.review_opened_at
            and ((new.status = 'completed' and new.confirmed_via = 'admin'
                  and e.decision = 'approved' and e.receipt = new.provider_reference)
                 or (new.status = 'failed' and e.decision in ('not_paid', 'refunded')))
        )
      ) then
        raise exception 'Illegal payment status change: % -> %.', old.status, new.status;
      end if;
      new.needs_review := false;
    elsif not (
      old.status = 'pending' and new.status in ('completed', 'failed', 'cancelled', 'expired', 'review')
      or old.status = 'expired' and new.status in ('completed', 'review')
      or old.status = 'failed' and new.status = 'review'
    ) then
      raise exception 'Illegal payment status change: % -> %.', old.status, new.status;
    end if;
  elsif old.status = 'review' and not v_unanswered then
    -- A payment under review is frozen until someone decides.
    if new is distinct from old then
      raise exception 'A payment under review cannot be changed.';
    end if;
    return new;
  end if;

  if new.status = 'review' then
    new.needs_review := true;
    new.review_reason := coalesce(new.review_reason, 'other');
    if old.status is distinct from 'review' or new.review_reason is distinct from old.review_reason then
      new.review_opened_at := now();
    end if;
  end if;

  -- Completing requires a VERIFIED success.
  if new.status = 'completed' then
    if new.result_code is distinct from 0 then
      raise exception 'A payment can only be completed with Daraja result code 0.';
    end if;
    if new.confirmed_via is null then
      raise exception 'A payment can only be completed once it is confirmed (callback or query).';
    end if;
    if new.confirmed_via = 'admin' and old.status is distinct from 'review' then
      raise exception 'Only a payment under review can be completed by an administrator.';
    end if;
    if new.needs_review then
      raise exception 'A payment flagged for review cannot be completed.';
    end if;
    if new.confirmed_via = 'callback' then
      if new.provider_reference is null or new.provider_reference = '' then
        raise exception 'A callback-confirmed payment needs its M-Pesa receipt number.';
      end if;
      if new.callback_amount is distinct from new.expected_amount::numeric then
        raise exception 'Payment amount mismatch: the callback reported % but % was expected.', new.callback_amount, new.expected_amount;
      end if;
    end if;
  end if;

  return new;
end;
$$;

-- 0031's rule, with one more status: a payment approved out of review is still stored as 'review' while it is
-- being completed. The proof is unchanged (this payment's own ledger credits, for the full amount).
create or replace function public.guard_paid_enrolments()
returns trigger
language plpgsql security definer
-- Empty, with every table named in full, so a temporary table can't stand in for a real one.
set search_path = '' as $$
begin
  if tg_op = 'UPDATE'
     and (new.student_id is distinct from old.student_id or new.activity_id is distinct from old.activity_id) then
    raise exception 'An enrolment cannot be moved to another student or activity.';
  end if;

  if tg_op = 'UPDATE' and old.status = 'active' and new.status = 'pending_payment' then
    raise exception 'An active enrolment cannot be put back to waiting for payment.';
  end if;

  if new.status is distinct from 'active' then
    return new;
  end if;

  -- Already active and not given more time (an empty end date means no end).
  if tg_op = 'UPDATE'
     and old.status = 'active'
     and (old.current_period_end is null or new.current_period_end <= old.current_period_end) then
    return new;
  end if;

  if not exists (select 1 from public.activities a where a.id = new.activity_id and a.price > 0) then
    return new;
  end if;

  if exists (
    select 1
    from public.payment_transactions p
    where p.subscription_id = new.id
      and p.student_id = new.student_id
      and p.status in ('pending', 'expired', 'review')
      and p.expected_amount = (
        select sum(l.amount)
        from public.wallet_ledger l
        where l.payment_transaction_id = p.id and l.entry_type = 'payment_credit'
      )
  ) then
    return new;
  end if;

  raise exception 'This activity must be paid for before joining.';
end;
$$;

-- The reconciliation claim (0027) may now also be taken for a payment that is only waiting for an answer.
create or replace function claim_payment_for_reconciliation(p_payment_id uuid, p_lease_minutes int)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_token uuid := gen_random_uuid();
begin
  if p_lease_minutes is null or p_lease_minutes <= 0 then
    raise exception 'p_lease_minutes must be a positive number of minutes, got %', p_lease_minutes;
  end if;

  update payment_transactions
    set reconciliation_claimed_at = now(), reconciliation_claim_token = v_token
    where id = p_payment_id
      and (status in ('pending', 'expired') or (status = 'review' and payment_review_is_unanswered(review_reason)))
      and (reconciliation_claimed_at is null or reconciliation_claimed_at < now() - make_interval(mins => p_lease_minutes));

  if found then
    return v_token;
  end if;
  return null;
end;
$$;

-- ------------------------------------------------------------
-- 4. Decisions. Failures meant for the administrator to read are raised as 'payment-review: <message>'.
-- ------------------------------------------------------------

-- Already enrolled through another completed payment, so completing this one would charge twice for the same time.
create or replace function payment_already_covered(p_payment_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
    from payment_transactions p
    join subscriptions s on s.id = p.subscription_id
    join payment_transactions other on other.subscription_id = p.subscription_id and other.id <> p.id and other.status = 'completed'
    where p.id = p_payment_id
      and s.status = 'active'
      and (s.current_period_end is null or s.current_period_end > now())
  );
$$;

create or replace function admin_resolve_payment(
  p_payment_id uuid, p_admin_id uuid, p_decision text, p_reason text, p_receipt text
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_payment payment_transactions;
  v_receipt text := nullif(upper(trim(coalesce(p_receipt, ''))), '');
begin
  if not exists (select 1 from profiles where id = p_admin_id and role = 'admin') then
    raise exception 'payment-review: Administrator access is required.';
  end if;
  if p_decision is null or p_decision not in ('approved', 'not_paid', 'refunded') then
    raise exception 'payment-review: Choose a decision.';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 10 then
    raise exception 'payment-review: Write a short explanation (at least 10 characters).';
  end if;

  select * into v_payment from payment_transactions where id = p_payment_id for update;
  if not found or v_payment.status <> 'review' then
    raise exception 'payment-review: This payment is no longer waiting for review.';
  end if;

  -- What M-Pesa itself reported wins over what was typed.
  if v_receipt is not null and coalesce(v_payment.provider_reference, '') <> '' and v_receipt <> upper(v_payment.provider_reference) then
    raise exception 'payment-review: The receipt doesn''t match the one M-Pesa reported for this payment.';
  end if;
  v_receipt := coalesce(upper(nullif(v_payment.provider_reference, '')), v_receipt);

  if p_decision = 'approved' then
    if v_receipt is null or v_receipt !~ '^[A-Z0-9]{8,12}$' then
      raise exception 'payment-review: Enter the M-Pesa receipt number from your M-Pesa statement.';
    end if;
    if exists (select 1 from payment_transactions where provider_reference = v_receipt and id <> p_payment_id) then
      raise exception 'payment-review: That receipt already belongs to another payment.';
    end if;
    if v_payment.callback_amount is distinct from null and v_payment.callback_amount <> v_payment.expected_amount then
      raise exception 'payment-review: The amount received is different from the price, so it can''t be approved. Refund it and ask the student to pay again.';
    end if;
    if payment_already_covered(p_payment_id) then
      raise exception 'payment-review: The student is already enrolled through another payment. Refund this one instead.';
    end if;
  end if;

  insert into payment_review_events (payment_transaction_id, admin_id, decision, reason, receipt)
  values (p_payment_id, p_admin_id, p_decision, trim(p_reason), v_receipt);

  if p_decision = 'approved' then
    update payment_transactions
      set status = 'completed', result_code = 0, confirmed_via = 'admin', provider_reference = v_receipt,
          reconciliation_claimed_at = null, reconciliation_claim_token = null
      where id = p_payment_id;
  else
    update payment_transactions
      set status = 'failed', reconciliation_claimed_at = null, reconciliation_claim_token = null
      where id = p_payment_id;
  end if;
end;
$$;

create or replace function mpesa_callback_item(p_payload jsonb, p_name text)
returns text language sql immutable set search_path = public, pg_temp as $$
  select i ->> 'Value'
  from jsonb_array_elements(
    case when jsonb_typeof(p_payload #> '{Body,stkCallback,CallbackMetadata,Item}') = 'array'
         then p_payload #> '{Body,stkCallback,CallbackMetadata,Item}' else '[]'::jsonb end) i
  where i ->> 'Name' = p_name
  limit 1;
$$;

-- Confirmations saying money was received that did not end up on any payment, and nobody has dealt with yet.
create or replace function payment_callback_needs_attention(p_callback mpesa_callbacks)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select p_callback.result_code = 0
    and (
      p_callback.outcome = 'unmatched'
      or (p_callback.outcome = 'rejected' and not exists (
            select 1 from payment_transactions p
            where p.status in ('completed', 'review')
              and (p.id = p_callback.payment_transaction_id or p.checkout_request_id = p_callback.checkout_request_id)))
      or (p_callback.outcome = 'amount_mismatch' and exists (
            select 1 from payment_transactions p where p.id = p_callback.payment_transaction_id and p.status = 'completed'))
    )
    and not exists (
      -- Repeats of one confirmation are one piece of work.
      select 1 from payment_review_events e join mpesa_callbacks c on c.id = e.callback_id
      where c.checkout_request_id is not distinct from p_callback.checkout_request_id
    )
    and not exists (
      -- It was sent to review on its payment, and that has been decided.
      select 1 from payment_review_events e join payment_transactions p on p.id = e.payment_transaction_id
      where p.checkout_request_id = p_callback.checkout_request_id
        and e.receipt is not distinct from upper(mpesa_callback_item(p_callback.payload, 'MpesaReceiptNumber'))
    )
    and not exists (
      select 1 from payment_transactions p
      where p.status = 'completed' and p.provider_reference = mpesa_callback_item(p_callback.payload, 'MpesaReceiptNumber')
    );
$$;

-- p_payment_id is only for 'approved': the student payment this money belongs to.
create or replace function admin_resolve_callback(
  p_callback_id bigint, p_admin_id uuid, p_decision text, p_reason text, p_payment_id uuid
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_callback mpesa_callbacks;
  v_payment payment_transactions;
  v_receipt text;
  v_amount numeric;
begin
  if not exists (select 1 from profiles where id = p_admin_id and role = 'admin') then
    raise exception 'payment-review: Administrator access is required.';
  end if;
  if p_decision is null or p_decision not in ('approved', 'refunded', 'dismissed') then
    raise exception 'payment-review: Choose a decision.';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 10 then
    raise exception 'payment-review: Write a short explanation (at least 10 characters).';
  end if;

  select * into v_callback from mpesa_callbacks where id = p_callback_id for update;
  if not found or not payment_callback_needs_attention(v_callback) then
    raise exception 'payment-review: This confirmation has already been dealt with.';
  end if;
  v_receipt := mpesa_callback_item(v_callback.payload, 'MpesaReceiptNumber');

  if p_decision = 'approved' then
    select * into v_payment from payment_transactions where id = p_payment_id for update;
    if not found then
      raise exception 'payment-review: Choose the payment this money belongs to.';
    end if;
    if v_payment.status not in ('pending', 'expired', 'failed', 'review') then
      raise exception 'payment-review: That payment is already %.', v_payment.status;
    end if;
    if v_payment.checkout_request_id is not null and v_payment.checkout_request_id is distinct from v_callback.checkout_request_id then
      raise exception 'payment-review: That payment belongs to a different M-Pesa request.';
    end if;
    v_amount := mpesa_callback_item(v_callback.payload, 'Amount')::numeric;
    if v_amount is distinct from v_payment.expected_amount::numeric then
      raise exception 'payment-review: The amount received is different from that payment''s price.';
    end if;

    if v_payment.status <> 'review' then
      update payment_transactions
        set status = 'review', result_code = 0,
            review_reason = case when v_payment.status = 'failed' then 'paid_after_failure' else 'unmatched_callback' end
        where id = p_payment_id;
    end if;
    perform admin_resolve_payment(p_payment_id, p_admin_id, 'approved', p_reason, v_receipt);
  end if;

  insert into payment_review_events (payment_transaction_id, callback_id, admin_id, decision, reason, receipt)
  values (case when p_decision = 'approved' then p_payment_id end, p_callback_id, p_admin_id, p_decision, trim(p_reason), v_receipt);
end;
$$;

-- ------------------------------------------------------------
-- 5. What is waiting for a person
-- ------------------------------------------------------------

create or replace function payment_attention_items()
returns table (
  item_key text, kind text, payment_id uuid, callback_id bigint, reason text, opened_at timestamptz,
  amount numeric, received_amount numeric, receipt text, payer_phone text,
  student_name text, coach_name text, activity_title text, already_covered boolean
)
language sql stable security definer set search_path = public, pg_temp as $$
  select 'payment:' || p.id || ':' || extract(epoch from p.review_opened_at)::bigint, 'payment', p.id, null::bigint,
         p.review_reason, p.review_opened_at, p.expected_amount::numeric, p.callback_amount, p.provider_reference,
         p.phone, st.full_name, co.full_name, a.title, payment_already_covered(p.id)
  from payment_transactions p
  join profiles st on st.id = p.student_id
  join profiles co on co.id = p.teacher_id
  join subscriptions s on s.id = p.subscription_id
  join activities a on a.id = s.activity_id
  where p.status = 'review'
  union all
  (select distinct on (c.checkout_request_id)
         'callback:' || coalesce(c.checkout_request_id, c.id::text), 'callback', null::uuid, c.id,
         c.outcome, c.received_at, null::numeric, mpesa_callback_item(c.payload, 'Amount')::numeric,
         mpesa_callback_item(c.payload, 'MpesaReceiptNumber'), mpesa_callback_item(c.payload, 'PhoneNumber'),
         null, null, null, false
  from mpesa_callbacks c
  where c.result_code = 0 and c.outcome in ('unmatched', 'rejected', 'amount_mismatch')
    and payment_callback_needs_attention(c)
  order by c.checkout_request_id, c.id)
  order by 6;
$$;

-- ------------------------------------------------------------
-- 6. Privileges: server only
-- ------------------------------------------------------------

revoke all on function
  payment_review_is_unanswered(text), payment_already_covered(uuid), mpesa_callback_item(jsonb, text),
  payment_callback_needs_attention(mpesa_callbacks), payment_attention_items(),
  admin_resolve_payment(uuid, uuid, text, text, text), admin_resolve_callback(bigint, uuid, text, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  payment_review_is_unanswered(text), payment_already_covered(uuid), payment_attention_items(),
  admin_resolve_payment(uuid, uuid, text, text, text), admin_resolve_callback(bigint, uuid, text, text, uuid)
  to service_role;


-- ############################################################################
-- ## migrations/0033_coach_loves_and_follows.sql
-- ############################################################################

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

-- ############################################################################
-- ## migrations/0034_protect_class_files.sql
-- ############################################################################
-- Protect class files, their names, and live-class entries.
--
-- Before: any signed-in account could open any file in activity-materials and lesson-materials (drafts too), and
-- file names and live-class entries of published classes could be read without logging in.
--
-- After:
--   * Activity files: the activity's own coach, admins, and students who are enrolled and cleared.
--   * Lesson files:   the lesson's own coach, admins, and anyone signed in and cleared, once the lesson is published.
--   * File names and live-class entries: the same people as before, but only signed in and cleared.
--   "Cleared" is age_cleared() (0011): an adult, or an under-18 whose parent or guardian approved the account.
--
-- Payment: a priced activity's enrolment can become 'active' only through a confirmed payment for the full amount
-- (guard_paid_enrolments, 0031 and 0032), so 'active' is the proof. Checking the price again here would shut out
-- students who joined properly while the activity was free.
--
-- Not touched: the coach's own upload/change/delete policies (*_teacher, *_teacher_write), and every other table.
-- No data changes. Undo with supabase/rollback/0034_protect_class_files_rollback.sql.

-- About the CALLER only. age_cleared(uuid) stays private, so nobody can ask about another person.
create function caller_age_cleared()
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select age_cleared(auth.uid());
$$;

-- May the CALLER open this activity's files as a student? Same meaning of "active" as messaging (0011): not past
-- its end date, and no end date means no end. Takes text because it is given a folder name, which may be anything.
create function caller_can_open_activity_files(p_activity text)
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select age_cleared(auth.uid()) and exists (
    select 1
    from subscriptions s
    join activities a on a.id = s.activity_id
    where s.student_id = auth.uid()
      and a.id::text = p_activity
      and a.status = 'published'
      and s.status = 'active'
      and (s.current_period_end is null or s.current_period_end > now())
  );
$$;

revoke all on function caller_age_cleared() from public, anon;
revoke all on function caller_can_open_activity_files(text) from public, anon;
grant execute on function caller_age_cleared() to authenticated, service_role;
grant execute on function caller_can_open_activity_files(text) to authenticated, service_role;

-- 1. The files themselves. Files are stored under "<activity or lesson id>/…".
alter policy "activity_materials_storage_read" on storage.objects to authenticated
  using (bucket_id = 'activity-materials' and (
    is_admin() or caller_can_open_activity_files((storage.foldername(name))[1])
  ));

alter policy "lesson_materials_storage_read" on storage.objects to authenticated
  using (bucket_id = 'lesson-materials' and (
    is_admin()
    or (caller_age_cleared() and exists (
      select 1 from lessons l
      where l.id::text = (storage.foldername(storage.objects.name))[1] and l.status = 'published'))
  ));

-- 2. File names.
alter policy "activity_materials_read" on activity_materials to authenticated
  using (exists (
    select 1 from activities a
    where a.id = activity_id
      and (a.teacher_id = auth.uid() or is_admin() or (a.status = 'published' and caller_age_cleared()))
  ));

alter policy "lesson_materials_read" on lesson_materials to authenticated
  using (exists (
    select 1 from lessons l
    where l.id = lesson_id
      and (l.teacher_id = auth.uid() or is_admin() or (l.status = 'published' and caller_age_cleared()))
  ));

-- 3. Live-class entries.
alter policy "live_sessions_read" on live_sessions to authenticated
  using (
    teacher_id = auth.uid()
    or is_admin()
    or (caller_age_cleared() and (
      (lesson_id is not null and exists (
        select 1 from lessons l where l.id = lesson_id and l.status = 'published'))
      or (activity_id is not null and exists (
        select 1 from activities a where a.id = activity_id and a.status = 'published'))
    ))
  );

-- ############################################################################
-- ## migrations/0035_login_for_class_details.sql
-- ############################################################################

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

-- ############################################################################
-- ## migrations/0036_lesson_pricing.sql
-- ############################################################################

-- Lessons can have a price, using the same fields, enrolments, M-Pesa payments and wallets as activities.
-- Run BEFORE the website release that uses it: the website already running keeps working with it.
--
-- What it adds:
--   * lessons.price and lessons.billing, the same two fields activities have. Every existing lesson becomes free
--     (0, 'free'), which is what it is today, so nobody loses access to anything.
--   * a 'term' billing period.
--   * subscriptions.lesson_id: an enrolment is for one activity or one lesson. Payments, the 70/30 split, wallets
--     and the ledger all hang off the enrolment, so they need no change of their own.
--   * the rule that a priced lesson opens only for a student who has paid, for as long as they paid for. Files,
--     file names, homework and live-class entries already follow the lesson's own reading rule (0034, 0035), so
--     changing that one rule covers all of them. The website shows a priced lesson's title and price to other
--     students through the server, which names each field (lib/lessons.ts).
--
-- How long a payment lasts: month 30 days, term 90 days; per lesson and one-time have no end (as for activities).
--
-- No data changes. Undo with supabase/rollback/0036_lesson_pricing_rollback.sql.

-- ------------------------------------------------------------
-- 1. Price and billing
-- ------------------------------------------------------------

-- A new enum value can't be used until this has committed, so the functions below compare billing as text.
alter type billing_cycle add value if not exists 'term' after 'month';

alter table lessons
  add column price numeric(10,2) not null default 0,
  add column billing billing_cycle not null default 'free',
  -- Whole shillings, up to M-Pesa's limit for one payment.
  add constraint lessons_price_valid check (price between 0 and 250000 and price = trunc(price)),
  add constraint lessons_free_means_no_price check ((billing = 'free') = (price = 0)),
  add constraint lessons_billing_offered check (billing not in ('week', 'day'));

-- ------------------------------------------------------------
-- 2. Enrolments: an activity or a lesson, never both or neither
-- ------------------------------------------------------------

alter table subscriptions
  add column lesson_id uuid references lessons(id) on delete cascade,
  alter column activity_id drop not null,
  add constraint subscriptions_one_parent check ((activity_id is null) <> (lesson_id is null)),
  add constraint subscriptions_student_id_lesson_id_key unique (student_id, lesson_id);

-- ------------------------------------------------------------
-- 3. Who may read a lesson
-- ------------------------------------------------------------

-- About the CALLER only. Same meaning of "active" as activity files (0034): not past its end date.
create function caller_has_paid_lesson(p_lesson uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select age_cleared(auth.uid()) and exists (
    select 1 from subscriptions s
    where s.student_id = auth.uid()
      and s.lesson_id = p_lesson
      and s.status = 'active'
      and (s.current_period_end is null or s.current_period_end > now())
  );
$$;
revoke all on function caller_has_paid_lesson(uuid) from public, anon;
grant execute on function caller_has_paid_lesson(uuid) to authenticated, service_role;

alter policy "lessons_read_published_or_own" on lessons
  using (
    (status = 'published' and (price = 0 or caller_has_paid_lesson(id)))
    or teacher_id = auth.uid()
    or is_admin()
  );

-- ------------------------------------------------------------
-- 4. A priced lesson, like a priced activity (0031, 0032), can only be joined by paying for it
-- ------------------------------------------------------------

create or replace function public.guard_paid_enrolments()
returns trigger
language plpgsql security definer
-- Empty, with every table named in full, so a temporary table can't stand in for a real one.
set search_path = '' as $$
begin
  if tg_op = 'UPDATE'
     and (new.student_id is distinct from old.student_id
          or new.activity_id is distinct from old.activity_id
          or new.lesson_id is distinct from old.lesson_id) then
    raise exception 'An enrolment cannot be moved to another student or activity.';
  end if;

  if tg_op = 'UPDATE' and old.status = 'active' and new.status = 'pending_payment' then
    raise exception 'An active enrolment cannot be put back to waiting for payment.';
  end if;

  if new.status is distinct from 'active' then
    return new;
  end if;

  -- Already active and not given more time (an empty end date means no end).
  if tg_op = 'UPDATE'
     and old.status = 'active'
     and (old.current_period_end is null or new.current_period_end <= old.current_period_end) then
    return new;
  end if;

  if not exists (select 1 from public.activities a where a.id = new.activity_id and a.price > 0)
     and not exists (select 1 from public.lessons l where l.id = new.lesson_id and l.price > 0) then
    return new;
  end if;

  if exists (
    select 1
    from public.payment_transactions p
    where p.subscription_id = new.id
      and p.student_id = new.student_id
      and p.status in ('pending', 'expired', 'review')
      and p.expected_amount = (
        select sum(l.amount)
        from public.wallet_ledger l
        where l.payment_transaction_id = p.id and l.entry_type = 'payment_credit'
      )
  ) then
    return new;
  end if;

  raise exception 'This % must be paid for before joining.', case when new.lesson_id is null then 'activity' else 'lesson' end;
end;
$$;

-- ------------------------------------------------------------
-- 5. Completing a payment: the crediting is 0013's, word for word; only the length of the enrolment looks at
--    lessons too, and knows a term
-- ------------------------------------------------------------

create or replace function handle_transaction_completed()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_teacher_pct int := payment_split_teacher_pct();
  v_platform_pct int := 100 - payment_split_teacher_pct();
  v_teacher_balance numeric;
  v_platform_balance numeric;
begin
  if new.status = 'completed' and (old.status is distinct from 'completed') then
    new.teacher_pct := v_teacher_pct;
    new.platform_pct := v_platform_pct;
    new.teacher_share := round(new.expected_amount * v_teacher_pct / 100.0, 2);
    new.platform_share := new.expected_amount - new.teacher_share;     -- the remainder, so the two are exact
    if new.teacher_share + new.platform_share <> new.expected_amount then
      raise exception 'Split error: % + % is not %.', new.teacher_share, new.platform_share, new.expected_amount;
    end if;
    new.completed_at := now();
    new.credited_at := now();
    new.paid_at := coalesce(new.paid_at, now());

    -- Coach wallet (unchanged column) and its ledger entry.
    update teacher_profiles
      set wallet_balance = wallet_balance + new.teacher_share
      where profile_id = new.teacher_id
      returning wallet_balance into v_teacher_balance;
    if not found then
      raise exception 'The coach''s wallet was not found, so payment % cannot be credited.', new.id;
    end if;
    insert into wallet_ledger (account_type, teacher_id, entry_type, amount, balance_after, payment_transaction_id)
    values ('teacher', new.teacher_id, 'payment_credit', new.teacher_share, v_teacher_balance, new.id);

    -- Platform wallet and its ledger entry.
    update platform_wallet set balance = balance + new.platform_share
      where id returning balance into v_platform_balance;
    if not found then
      raise exception 'The platform wallet was not found, so payment % cannot be credited.', new.id;
    end if;
    insert into wallet_ledger (account_type, teacher_id, entry_type, amount, balance_after, payment_transaction_id)
    values ('platform', null, 'payment_credit', new.platform_share, v_platform_balance, new.id);

    update subscriptions s
      set status = 'active',
          current_period_end = case coalesce(
              (select a.billing::text from activities a where a.id = s.activity_id),
              (select l.billing::text from lessons l where l.id = s.lesson_id))
            when 'month' then now() + interval '30 days'
            when 'term' then now() + interval '90 days'
            when 'week' then now() + interval '7 days'
            when 'day' then now() + interval '1 day'
            else null
          end
      where s.id = new.subscription_id;
  end if;
  return new;
end;
$$;

-- ------------------------------------------------------------
-- 6. The admin's list of payments to look at (0032) includes payments for lessons
-- ------------------------------------------------------------

create or replace function payment_attention_items()
returns table (
  item_key text, kind text, payment_id uuid, callback_id bigint, reason text, opened_at timestamptz,
  amount numeric, received_amount numeric, receipt text, payer_phone text,
  student_name text, coach_name text, activity_title text, already_covered boolean
)
language sql stable security definer set search_path = public, pg_temp as $$
  select 'payment:' || p.id || ':' || extract(epoch from p.review_opened_at)::bigint, 'payment', p.id, null::bigint,
         p.review_reason, p.review_opened_at, p.expected_amount::numeric, p.callback_amount, p.provider_reference,
         p.phone, st.full_name, co.full_name, coalesce(a.title, l.title), payment_already_covered(p.id)
  from payment_transactions p
  join profiles st on st.id = p.student_id
  join profiles co on co.id = p.teacher_id
  join subscriptions s on s.id = p.subscription_id
  left join activities a on a.id = s.activity_id
  left join lessons l on l.id = s.lesson_id
  where p.status = 'review'
  union all
  (select distinct on (c.checkout_request_id)
         'callback:' || coalesce(c.checkout_request_id, c.id::text), 'callback', null::uuid, c.id,
         c.outcome, c.received_at, null::numeric, mpesa_callback_item(c.payload, 'Amount')::numeric,
         mpesa_callback_item(c.payload, 'MpesaReceiptNumber'), mpesa_callback_item(c.payload, 'PhoneNumber'),
         null, null, null, false
  from mpesa_callbacks c
  where c.result_code = 0 and c.outcome in ('unmatched', 'rejected', 'amount_mismatch')
    and payment_callback_needs_attention(c)
  order by c.checkout_request_id, c.id)
  order by 6;
$$;

-- ############################################################################
-- ## migrations/0037_video_streams.sql
-- ############################################################################
-- Better video playback: remembers which uploaded video has a copy at the video service (Bunny Stream), where
-- it is offered in several qualities. The uploaded file in Storage stays the original and is never changed.
--
-- A separate table, so nothing about lessons, activities, their files or who may open them changes. Only the
-- server reads or writes it: a student gets a short-lived link, made after the file itself was found to be theirs.
create table video_streams (
  id uuid primary key default gen_random_uuid(),
  bucket text not null check (bucket in ('lesson-materials', 'activity-materials')),
  storage_path text not null,
  provider_video_id uuid,
  -- sending: being copied · processing: the service is making the qualities · ready: can be watched
  -- failed: tried again later, a few times · deleting: the original is gone, so the copy must go too
  status text not null default 'sending' check (status in ('sending', 'processing', 'ready', 'failed', 'deleting')),
  attempts int not null default 1,
  width int,
  height int,
  duration_seconds int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (bucket, storage_path)
);

alter table video_streams enable row level security;
revoke all on video_streams from public, anon, authenticated;
grant select, insert, update, delete on video_streams to service_role;

-- ############################################################################
-- ## migrations/0038_revision_centre.sql
-- ############################################################################
-- Modern Talent Hub — School Revision & Practice Centre.
-- Run this file ONCE, before the website version that uses it. Adds NEW objects only; nothing existing is
-- changed, and it does not need 0037.
--
-- Who may do what (all of it enforced here, not only in the app):
--   * Browsers can touch NONE of these tables: no grant and no policy exists. Everything goes through the
--     functions below, which only the server (service role) can run, after it has worked out who is asking.
--   * A student reads only their own tests and results, and is never handed an answer key before the test is
--     submitted. Tests are free: nothing here looks at payments.
--   * Only an ADMINISTRATOR can approve a question written by AI, or one from an official paper. A question a
--     person wrote can also be approved by another teacher who has been given question access.
--   * Changing an approved question sends it back for review, so students only see wording that was approved.
--   * A teacher sees results by name only for students actively enrolled with them. Otherwise: totals only.
--
-- Each test keeps its own copy of the questions, so later edits never change a finished test.
-- Failures are raised as "revision:<reason>" (see lib/revision/rules.ts for the words people see).

-- ------------------------------------------------------------
-- Curriculum: subject + grade -> strand -> sub-strand -> topic -> learning outcomes
-- ------------------------------------------------------------
create table revision_strands (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references subjects(id) on delete restrict,
  grade_code text not null check (education_level_for_grade(grade_code) is not null),
  name text not null check (char_length(name) between 1 and 120),
  order_index int not null default 0,
  unique (subject_id, grade_code, name)
);

create table revision_sub_strands (
  id uuid primary key default gen_random_uuid(),
  strand_id uuid not null references revision_strands(id) on delete restrict,
  name text not null check (char_length(name) between 1 and 120),
  order_index int not null default 0,
  unique (strand_id, name)
);

create table revision_topics (
  id uuid primary key default gen_random_uuid(),
  sub_strand_id uuid not null references revision_sub_strands(id) on delete restrict,
  -- Copies of the strand's subject and grade (a trigger keeps them right), so lists need no joins.
  subject_id uuid not null references subjects(id) on delete restrict,
  grade_code text not null,
  name text not null check (char_length(name) between 1 and 120),
  order_index int not null default 0,
  unique (sub_strand_id, name)
);
create index revision_topics_place_idx on revision_topics (grade_code, subject_id, order_index);

create table revision_outcomes (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references revision_topics(id) on delete cascade,
  description text not null check (char_length(description) between 1 and 300),
  order_index int not null default 0,
  unique (topic_id, description)
);

create or replace function revision_strand_check() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from subjects s where s.id = new.subject_id and s.level = education_level_for_grade(new.grade_code)) then
    raise exception 'revision:grade_mismatch';
  end if;
  return new;
end;
$$;
create trigger trg_revision_strand_check before insert or update on revision_strands
  for each row execute function revision_strand_check();

create or replace function revision_topic_place() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  select st.subject_id, st.grade_code into new.subject_id, new.grade_code
  from revision_sub_strands ss join revision_strands st on st.id = ss.strand_id
  where ss.id = new.sub_strand_id;
  return new;
end;
$$;
create trigger trg_revision_topic_place before insert or update on revision_topics
  for each row execute function revision_topic_place();

-- ------------------------------------------------------------
-- Question bank
-- ------------------------------------------------------------
create table revision_questions (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references revision_topics(id) on delete restrict,
  subject_id uuid not null references subjects(id) on delete restrict,
  grade_code text not null,
  kind text not null check (kind in ('multiple_choice', 'true_false', 'fill_blank', 'short_answer', 'long_answer')),
  difficulty text not null check (difficulty in ('easy', 'intermediate', 'advanced')),
  prompt text not null check (char_length(prompt) between 3 and 4000),
  figure jsonb check (figure is null or jsonb_typeof(figure) = 'object'),
  explanation text not null check (char_length(explanation) between 3 and 4000),
  common_mistake text check (char_length(common_mistake) <= 1000),
  marks int not null check (marks between 1 and 20),
  exam_style boolean not null default false,
  -- ai: written by AI · teacher: written by a person · official: from an authorised past paper
  origin text not null check (origin in ('ai', 'teacher', 'official')),
  -- Official questions only: which paper, and the permission to use it.
  source_note text check (char_length(source_note) <= 500),
  status text not null default 'in_review' check (status in ('in_review', 'approved', 'rejected', 'retired')),
  version int not null default 1,
  ai_check jsonb,
  seed_key text unique,
  content_hash text not null,
  created_by uuid references profiles(id) on delete set null,
  reviewed_by uuid references profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (char_length(review_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (topic_id, content_hash),
  check (origin <> 'official' or coalesce(btrim(source_note), '') <> '')
);
create index revision_questions_live_idx on revision_questions (grade_code, subject_id, topic_id) where status = 'approved';
create index revision_questions_list_idx on revision_questions (status, grade_code, subject_id, created_at desc, id);
create index revision_questions_topic_idx on revision_questions (topic_id, status);
create index revision_questions_hash_idx on revision_questions (content_hash);
create trigger trg_revision_questions_updated_at before update on revision_questions
  for each row execute function set_updated_at();

create table revision_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references revision_questions(id) on delete cascade,
  position smallint not null check (position between 1 and 4),
  body text not null check (char_length(body) between 1 and 500),
  is_correct boolean not null default false,
  unique (question_id, position)
);
-- Exactly one correct option is checked when a question is saved; this stops a second one ever existing.
create unique index revision_options_one_correct on revision_options (question_id) where is_correct;

create table revision_answer_keys (
  question_id uuid primary key references revision_questions(id) on delete cascade,
  accepted text[] not null default '{}',             -- fill in the blank: every answer that counts as right
  marking_points jsonb not null default '[]'::jsonb, -- written answers: [{"text","keywords":[..],"marks"}]
  model_answer text check (char_length(model_answer) <= 4000)
);

create table revision_review_events (
  id bigint generated always as identity primary key,
  question_id uuid not null references revision_questions(id) on delete cascade,
  question_version int not null,
  actor_id uuid references profiles(id) on delete set null,
  action text not null check (action in ('created', 'edited', 'approve', 'reject', 'retire', 'reopen')),
  note text,
  created_at timestamptz not null default now()
);
create index revision_review_events_question_idx on revision_review_events (question_id, id desc);

-- Teachers an administrator has allowed to manage questions.
create table revision_editors (
  teacher_id uuid primary key references profiles(id) on delete cascade,
  granted_by uuid references profiles(id) on delete set null,
  granted_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- Papers and set assessments
-- ------------------------------------------------------------
create table revision_assessments (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 150),
  kind text not null check (kind in ('topic_test', 'practice_paper', 'mock_exam', 'past_paper')),
  subject_id uuid not null references subjects(id) on delete restrict,
  grade_code text not null,
  duration_minutes int check (duration_minutes between 1 and 240),
  instructions text check (char_length(instructions) <= 2000),
  permission_note text check (char_length(permission_note) <= 500),
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'past_paper' or coalesce(btrim(permission_note), '') <> '')
);
create index revision_assessments_place_idx on revision_assessments (status, grade_code, subject_id);
create index revision_assessments_author_idx on revision_assessments (created_by);
create trigger trg_revision_assessments_updated_at before update on revision_assessments
  for each row execute function set_updated_at();

create table revision_assessment_questions (
  assessment_id uuid not null references revision_assessments(id) on delete cascade,
  question_id uuid not null references revision_questions(id) on delete cascade,
  position int not null,
  primary key (assessment_id, question_id),
  unique (assessment_id, position)
);
create index revision_assessment_questions_q_idx on revision_assessment_questions (question_id);

-- A paper set for one student, by their own teacher or an administrator. It works whether or not the paper is
-- published to the whole grade, so a teacher can give an exam to their own students only.
create table revision_assignments (
  assessment_id uuid not null references revision_assessments(id) on delete cascade,
  student_id uuid not null references profiles(id) on delete cascade,
  assigned_by uuid references profiles(id) on delete set null,
  due_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (assessment_id, student_id)
);
create index revision_assignments_student_idx on revision_assignments (student_id);
create index revision_assignments_by_idx on revision_assignments (assigned_by);

-- ------------------------------------------------------------
-- Tests taken by students, their answers and results
-- ------------------------------------------------------------
create table revision_attempts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references profiles(id) on delete cascade,
  -- Made by the browser once per "Start" tap: a double tap or a retry gives back the same test.
  request_id uuid not null,
  mode text not null check (mode in ('quick', 'topic', 'random', 'timed', 'exam', 'weak', 'assessment')),
  title text not null,
  grade_code text not null,
  subject_id uuid references subjects(id) on delete restrict,
  topic_id uuid references revision_topics(id) on delete set null,
  assessment_id uuid references revision_assessments(id) on delete set null,
  -- in_progress: can be answered · marking: closed, being marked · submitted: results are ready
  status text not null default 'in_progress' check (status in ('in_progress', 'marking', 'submitted')),
  started_at timestamptz not null default now(),
  deadline_at timestamptz,
  submitted_at timestamptz,
  auto_submitted boolean not null default false,
  seconds_taken int,
  question_count int not null default 0,
  total_marks int not null default 0,
  marks_obtained numeric(7,2),
  correct_count int,
  partial_count int,
  incorrect_count int,
  unanswered_count int,
  review_count int not null default 0,
  unique (student_id, request_id)
);
create index revision_attempts_student_idx on revision_attempts (student_id, status, started_at desc);
create index revision_attempts_subject_idx on revision_attempts (subject_id);
create index revision_attempts_assessment_idx on revision_attempts (assessment_id);

create table revision_attempt_items (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references revision_attempts(id) on delete cascade,
  student_id uuid not null references profiles(id) on delete cascade,
  position int not null,
  question_id uuid references revision_questions(id) on delete set null,
  topic_id uuid references revision_topics(id) on delete set null,
  marks int not null,
  question jsonb not null,    -- what the student may see during the test
  answer_key jsonb not null,  -- never leaves the database until the test is closed
  response jsonb,
  answered_at timestamptz,
  outcome text check (outcome in ('correct', 'partial', 'incorrect', 'unanswered')),
  marks_awarded numeric(6,2) check (marks_awarded >= 0 and marks_awarded <= marks),
  first_marks numeric(6,2),   -- what the computer gave, kept when a person changes the marks
  feedback text check (char_length(feedback) <= 2000),
  needs_review boolean not null default false,
  marked_by uuid references profiles(id) on delete set null,
  marked_at timestamptz,
  unique (attempt_id, position)
);
create index revision_items_student_topic_idx on revision_attempt_items (student_id, topic_id);
create index revision_items_student_question_idx on revision_attempt_items (student_id, question_id);
create index revision_items_topic_idx on revision_attempt_items (topic_id) where outcome is not null;
create index revision_items_question_idx on revision_attempt_items (question_id) where outcome is not null;
create index revision_items_review_idx on revision_attempt_items (marked_at, id) where needs_review;
create index revision_items_picture_idx on revision_attempt_items ((question #>> '{figure,path}')) where question #>> '{figure,path}' is not null;

-- One row per student and topic, worked out again from their last 10 answers after every test.
create table revision_topic_progress (
  student_id uuid not null references profiles(id) on delete cascade,
  topic_id uuid not null references revision_topics(id) on delete cascade,
  answered int not null,
  recent_percent int not null check (recent_percent between 0 and 100),
  level text not null check (level in ('mastered', 'learning', 'revise')),
  updated_at timestamptz not null default now(),
  primary key (student_id, topic_id)
);
create index revision_progress_topic_idx on revision_topic_progress (topic_id);

-- Requests to the AI question writer (switched off unless the website has a key). For the monthly limit.
create table revision_ai_jobs (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid references profiles(id) on delete set null,
  topic_id uuid references revision_topics(id) on delete set null,
  question_count int not null check (question_count between 1 and 20),
  status text not null default 'running' check (status in ('running', 'done', 'failed')),
  added int not null default 0,
  model text,
  input_tokens int,
  output_tokens int,
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index revision_ai_jobs_created_idx on revision_ai_jobs (created_at);

-- ------------------------------------------------------------
-- Who is who
-- ------------------------------------------------------------
create or replace function revision_is_admin(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from profiles where id = p_user and role = 'admin');
$$;

create or replace function revision_is_teacher(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from profiles p join teacher_profiles t on t.profile_id = p.id
    where p.id = p_user and p.role = 'teacher' and t.approved
  ) and age_cleared(p_user);
$$;

create or replace function revision_can_manage(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select revision_is_admin(p_user)
      or (revision_is_teacher(p_user) and exists (select 1 from revision_editors where teacher_id = p_user));
$$;

-- Is this student actively enrolled in this teacher's own activity or lesson right now?
create or replace function revision_teaches(p_teacher uuid, p_student uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select revision_is_teacher(p_teacher) and age_cleared(p_student) and exists (
    select 1 from subscriptions s
    left join activities a on a.id = s.activity_id
    left join lessons l on l.id = s.lesson_id
    where s.teacher_id = p_teacher and s.student_id = p_student
      and coalesce(a.teacher_id, l.teacher_id) = p_teacher
      and s.status = 'active'
      and (s.current_period_end is null or s.current_period_end > now())
  );
$$;

create or replace function _revision_require_student(p_user uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from profiles where id = p_user and role = 'student') or not age_cleared(p_user) then
    raise exception 'revision:not_allowed';
  end if;
end;
$$;

create or replace function _revision_require_manager(p_user uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not revision_can_manage(p_user) then raise exception 'revision:not_allowed'; end if;
end;
$$;

create or replace function revision_set_editor(p_admin uuid, p_teacher uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not revision_is_admin(p_admin) then raise exception 'revision:not_allowed'; end if;
  if p_on then
    if not revision_is_teacher(p_teacher) then raise exception 'revision:not_teacher'; end if;
    insert into revision_editors (teacher_id, granted_by) values (p_teacher, p_admin) on conflict do nothing;
  else
    delete from revision_editors where teacher_id = p_teacher;
  end if;
end;
$$;

-- ------------------------------------------------------------
-- Curriculum and questions: writing
-- ------------------------------------------------------------
create or replace function _revision_topic(p_subject uuid, p_grade text, p_strand text, p_sub text, p_topic text, p_outcomes jsonb)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_strand uuid; v_sub uuid; v_topic uuid;
begin
  if coalesce(btrim(p_strand), '') = '' or coalesce(btrim(p_sub), '') = '' or coalesce(btrim(p_topic), '') = '' then
    raise exception 'revision:topic_names';
  end if;
  insert into revision_strands (subject_id, grade_code, name, order_index)
  values (p_subject, p_grade, btrim(p_strand),
          (select count(*) + 1 from revision_strands where subject_id = p_subject and grade_code = p_grade))
  on conflict (subject_id, grade_code, name) do update set name = excluded.name returning id into v_strand;
  insert into revision_sub_strands (strand_id, name, order_index)
  values (v_strand, btrim(p_sub), (select count(*) + 1 from revision_sub_strands where strand_id = v_strand))
  on conflict (strand_id, name) do update set name = excluded.name returning id into v_sub;
  insert into revision_topics (sub_strand_id, subject_id, grade_code, name, order_index)
  values (v_sub, p_subject, p_grade, btrim(p_topic),
          (select count(*) + 1 from revision_topics where subject_id = p_subject and grade_code = p_grade))
  on conflict (sub_strand_id, name) do update set name = excluded.name returning id into v_topic;
  insert into revision_outcomes (topic_id, description, order_index)
  select v_topic, btrim(o.value), o.ordinality from jsonb_array_elements_text(coalesce(p_outcomes, '[]'::jsonb)) with ordinality o
  where btrim(o.value) <> ''
  on conflict (topic_id, description) do nothing;
  return v_topic;
end;
$$;

create or replace function revision_save_topic(p_actor uuid, p_subject uuid, p_grade text, p_strand text, p_sub_strand text, p_topic text, p_outcomes jsonb)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_manager(p_actor);
  return _revision_topic(p_subject, p_grade, p_strand, p_sub_strand, p_topic, p_outcomes);
end;
$$;

-- The same question typed again gives the same code: capitals, extra spaces, the last full stop or question mark, and
-- the order of the answers make no difference. Signs inside the question do (7 + 5 is not 7 - 5).
create or replace function _revision_plain(p_text text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select lower(regexp_replace(regexp_replace(btrim(coalesce(p_text, '')), '\s+', ' ', 'g'), '[\s.?!:]+$', ''));
$$;
create or replace function _revision_hash(p_prompt text, p_options jsonb, p_figure text, p_accepted text[]) returns text
language sql immutable set search_path = public, pg_temp as $$
  select md5(jsonb_build_array(_revision_plain(p_prompt),
    (select jsonb_agg(x order by x) from (select _revision_plain(o.value ->> 'text') || case when (o.value ->> 'correct')::boolean then ' *' else '' end as x
       from jsonb_array_elements(p_options) o) y),
    coalesce(p_figure, ''),
    (select jsonb_agg(x order by x) from (select distinct _revision_plain(a) as x from unnest(p_accepted) a) z))::text);
$$;

-- Writes a question with its options and answer key, after checking it is complete. Always ends "in review".
create or replace function _revision_write_question(p_id uuid, p_topic uuid, p_data jsonb, p_origin text, p_actor uuid, p_seed_key text)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid := p_id;
  v_version int;
  v_kind text := p_data ->> 'kind';
  v_topic revision_topics%rowtype;
  v_options jsonb := coalesce(nullif(p_data -> 'options', 'null'::jsonb), '[]'::jsonb);
  v_points jsonb := coalesce(nullif(p_data -> 'points', 'null'::jsonb), '[]'::jsonb);
  v_accepted text[];
  v_marks int := coalesce((p_data ->> 'marks')::int, 1);
  v_hash text;
begin
  select * into v_topic from revision_topics where id = p_topic;
  if not found then raise exception 'revision:topic_missing'; end if;
  if jsonb_typeof(v_options) <> 'array' or jsonb_typeof(v_points) <> 'array' then raise exception 'revision:bad_question'; end if;

  select coalesce(array_agg(btrim(a.value)), '{}') into v_accepted
  from jsonb_array_elements_text(coalesce(nullif(p_data -> 'accepted', 'null'::jsonb), '[]'::jsonb)) a where btrim(a.value) <> '';

  if v_kind in ('multiple_choice', 'true_false') then
    if jsonb_array_length(v_options) <> (case v_kind when 'multiple_choice' then 4 else 2 end) then
      raise exception 'revision:option_count';
    end if;
    if (select count(*) from jsonb_array_elements(v_options) o where (o.value ->> 'correct')::boolean) <> 1 then
      raise exception 'revision:one_correct';
    end if;
    if (select count(distinct btrim(o.value ->> 'text')) from jsonb_array_elements(v_options) o where btrim(coalesce(o.value ->> 'text', '')) <> '')
       <> jsonb_array_length(v_options) then
      raise exception 'revision:option_text';
    end if;
  elsif v_kind = 'fill_blank' then
    if cardinality(v_accepted) = 0 then raise exception 'revision:no_answer'; end if;
  elsif v_kind in ('short_answer', 'long_answer') then
    if jsonb_array_length(v_points) = 0 or exists (
      select 1 from jsonb_array_elements(v_points) p
      where btrim(coalesce(p.value ->> 'text', '')) = '' or coalesce((p.value ->> 'marks')::int, 0) < 1
         or jsonb_typeof(p.value -> 'keywords') is distinct from 'array' or jsonb_array_length(p.value -> 'keywords') = 0
    ) then
      raise exception 'revision:marking_points';
    end if;
    if (select sum((p.value ->> 'marks')::int) from jsonb_array_elements(v_points) p) <> v_marks then
      raise exception 'revision:marks_total';
    end if;
  else
    raise exception 'revision:bad_question';
  end if;

  v_hash := _revision_hash(p_data ->> 'prompt', v_options, p_data ->> 'figure', v_accepted);
  -- Looked for in the whole subject and grade, not only this topic.
  if exists (select 1 from revision_questions where content_hash = v_hash and subject_id = v_topic.subject_id and grade_code = v_topic.grade_code
             and id is distinct from p_id) then
    raise exception 'revision:duplicate';
  end if;

  if v_id is null then
    insert into revision_questions
      (topic_id, subject_id, grade_code, kind, difficulty, prompt, figure, explanation, common_mistake, marks, exam_style,
       origin, source_note, ai_check, seed_key, content_hash, created_by)
    values
      (p_topic, v_topic.subject_id, v_topic.grade_code, v_kind, p_data ->> 'difficulty', btrim(p_data ->> 'prompt'),
       nullif(p_data -> 'figure', 'null'::jsonb), btrim(p_data ->> 'explanation'), nullif(btrim(p_data ->> 'common_mistake'), ''),
       v_marks, coalesce((p_data ->> 'exam_style')::boolean, false), p_origin, nullif(btrim(p_data ->> 'source_note'), ''),
       nullif(p_data -> 'ai_check', 'null'::jsonb), p_seed_key, v_hash, p_actor)
    returning id, version into v_id, v_version;
  else
    update revision_questions set
      topic_id = p_topic, subject_id = v_topic.subject_id, grade_code = v_topic.grade_code, kind = v_kind,
      difficulty = p_data ->> 'difficulty', prompt = btrim(p_data ->> 'prompt'), figure = nullif(p_data -> 'figure', 'null'::jsonb),
      explanation = btrim(p_data ->> 'explanation'), common_mistake = nullif(btrim(p_data ->> 'common_mistake'), ''),
      marks = v_marks, exam_style = coalesce((p_data ->> 'exam_style')::boolean, false), origin = p_origin,
      source_note = nullif(btrim(p_data ->> 'source_note'), ''), content_hash = v_hash,
      status = 'in_review', reviewed_by = null, reviewed_at = null, review_note = null, ai_check = null, version = version + 1
    where id = v_id returning version into v_version;
    delete from revision_options where question_id = v_id;
    delete from revision_answer_keys where question_id = v_id;
  end if;

  insert into revision_options (question_id, position, body, is_correct)
  select v_id, o.ordinality, btrim(o.value ->> 'text'), coalesce((o.value ->> 'correct')::boolean, false)
  from jsonb_array_elements(v_options) with ordinality o
  where v_kind in ('multiple_choice', 'true_false');
  insert into revision_answer_keys (question_id, accepted, marking_points, model_answer)
  values (v_id,
          case when v_kind = 'fill_blank' then v_accepted else '{}' end,
          case when v_kind in ('short_answer', 'long_answer') then v_points else '[]'::jsonb end,
          nullif(btrim(p_data ->> 'model_answer'), ''));
  insert into revision_review_events (question_id, question_version, actor_id, action)
  values (v_id, v_version, p_actor, case when p_id is null then 'created' else 'edited' end);
  return v_id;
end;
$$;

-- The words that make two questions alike: the question and its right answer, without a long quoted reading passage
-- (many questions can share one).
create or replace function _revision_words(p_text text) returns text[]
language sql immutable set search_path = public, pg_temp as $$
  select coalesce(array_agg(distinct w), '{}') from regexp_split_to_table(lower(regexp_replace(p_text, '"[^"]{60,}"', ' ', 'g')), '[^[:alnum:]]+') w where w <> '';
$$;

-- For the reviewer: other questions of the same subject and grade that share at least 7 in 10 of their words.
-- Only a warning. Exact copies never get this far.
create or replace function revision_similar(p_actor uuid, p_ids jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_manager(p_actor);
  if jsonb_typeof(p_ids) <> 'array' or jsonb_array_length(p_ids) > 100 then raise exception 'revision:bad_question'; end if;
  return (
    with asked as materialized (select id, subject_id, grade_code from revision_questions where id in (select value::uuid from jsonb_array_elements_text(p_ids))),
    bank as materialized (
      select q.id, q.subject_id, q.grade_code, q.prompt, q.status, t.name as topic,
             _revision_words(q.prompt || ' ' || coalesce((select o.body from revision_options o where o.question_id = q.id and o.is_correct), k.accepted[1], '')) as words
      from revision_questions q join revision_topics t on t.id = q.topic_id join revision_answer_keys k on k.question_id = q.id
      where q.status <> 'rejected' and (q.subject_id, q.grade_code) in (select subject_id, grade_code from asked)
         or q.id in (select id from asked)
    )
    select coalesce(jsonb_agg(jsonb_build_object('for', m.id, 'id', b.id, 'prompt', b.prompt, 'topic', b.topic, 'status', b.status) order by m.id, b.id), '[]'::jsonb)
    from asked a join bank m on m.id = a.id
    join bank b on b.id <> m.id and b.subject_id = m.subject_id and b.grade_code = m.grade_code and b.status <> 'rejected'
    cross join lateral (select count(*) as same from (select unnest(m.words) intersect select unnest(b.words)) x) c
    where c.same >= 0.7 * (cardinality(m.words) + cardinality(b.words) - c.same) and c.same > 0);
end;
$$;

create or replace function revision_save_question(p_actor uuid, p_id uuid, p_version int, p_topic uuid, p_data jsonb)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old revision_questions%rowtype;
  v_origin text := case when p_data ->> 'origin' = 'official' then 'official' else 'teacher' end;
begin
  perform _revision_require_manager(p_actor);
  if p_id is not null then
    select * into v_old from revision_questions where id = p_id for update;
    if not found then raise exception 'revision:not_found'; end if;
    if v_old.version is distinct from p_version then raise exception 'revision:changed'; end if;
    if v_old.origin = 'ai' then v_origin := 'ai'; end if; -- once AI-written, always labelled and approved as such
  end if;
  if (v_origin = 'official' or v_old.origin = 'official') and not revision_is_admin(p_actor) then
    raise exception 'revision:admin_only';
  end if;
  if v_origin = 'official' and coalesce(btrim(p_data ->> 'source_note'), '') = '' then raise exception 'revision:permission_needed'; end if;
  return _revision_write_question(p_id, p_topic, p_data, v_origin, p_actor, null);
end;
$$;

-- Adds many AI-written questions to the review queue (the starter set, or the AI question writer). Anything
-- already in the bank is skipped, so running it again is safe. Nothing here is ever approved.
create or replace function revision_import_questions(p_admin uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_item jsonb; v_subject uuid; v_topic uuid; v_added int := 0; v_skipped int := 0;
begin
  if not revision_is_admin(p_admin) then raise exception 'revision:not_allowed'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 then raise exception 'revision:bad_question'; end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if v_item ->> 'key' is not null and exists (select 1 from revision_questions where seed_key = v_item ->> 'key') then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    v_topic := (v_item ->> 'topic_id')::uuid;
    if v_topic is null then
      select id into v_subject from subjects
      where name = v_item ->> 'subject' and level = education_level_for_grade(v_item ->> 'grade');
      if v_subject is null then v_skipped := v_skipped + 1; continue; end if;
      v_topic := _revision_topic(v_subject, v_item ->> 'grade', v_item ->> 'strand', v_item ->> 'sub_strand', v_item ->> 'topic', v_item -> 'outcomes');
    end if;
    begin
      perform _revision_write_question(null, v_topic, v_item, 'ai', p_admin, v_item ->> 'key');
      v_added := v_added + 1;
    exception when raise_exception then
      if sqlerrm <> 'revision:duplicate' then raise; end if;
      v_skipped := v_skipped + 1;
    end;
  end loop;
  return jsonb_build_object('added', v_added, 'skipped', v_skipped);
end;
$$;

-- p_items: [{"id","version"}]. The version is the one the reviewer was looking at: if the question has been
-- edited since, nothing is approved.
create or replace function revision_review_questions(p_actor uuid, p_items jsonb, p_action text, p_note text) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_item jsonb; v_q revision_questions%rowtype; v_done int := 0; v_admin boolean := revision_is_admin(p_actor);
begin
  perform _revision_require_manager(p_actor);
  if p_action not in ('approve', 'reject', 'retire', 'reopen') then raise exception 'revision:bad_question'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'revision:bad_question'; end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    select * into v_q from revision_questions where id = (v_item ->> 'id')::uuid for update;
    if not found then raise exception 'revision:not_found'; end if;
    if v_q.version is distinct from (v_item ->> 'version')::int then raise exception 'revision:changed'; end if;
    if not v_admin and v_q.origin <> 'teacher' then raise exception 'revision:admin_only'; end if;
    -- AI-written and official questions are read and approved one by one, never as a batch.
    if p_action = 'approve' and v_q.origin <> 'teacher' and jsonb_array_length(p_items) > 1 then raise exception 'revision:one_at_a_time'; end if;
    if not v_admin and p_action = 'approve' and v_q.created_by = p_actor then raise exception 'revision:own_question'; end if;
    update revision_questions set
      status = case p_action when 'approve' then 'approved' when 'reject' then 'rejected' when 'retire' then 'retired' else 'in_review' end,
      reviewed_by = p_actor, reviewed_at = now(), review_note = nullif(btrim(p_note), '')
    where id = v_q.id;
    insert into revision_review_events (question_id, question_version, actor_id, action, note)
    values (v_q.id, v_q.version, p_actor, p_action, nullif(btrim(p_note), ''));
    v_done := v_done + 1;
  end loop;
  return v_done;
end;
$$;

-- ------------------------------------------------------------
-- Carrying decisions from the practice site to this one
-- ------------------------------------------------------------
-- An administrator approves the starter questions on the practice site. Those decisions ship with the app
-- (lib/revision/starter/decisions.json) and can be repeated here, so nobody has to read 468 questions twice.

-- Everything a reviewer sees, as one short code. content_hash is not enough for this: it leaves out the explanation,
-- the marks and the marking guide.
create or replace function _revision_fingerprint(p_question uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select encode(sha256(convert_to(jsonb_build_object(
    'subject', s.name, 'grade', q.grade_code, 'strand', st.name, 'sub_strand', ss.name, 'topic', t.name,
    'kind', q.kind, 'difficulty', q.difficulty, 'prompt', q.prompt, 'figure', q.figure, 'explanation', q.explanation,
    'common_mistake', q.common_mistake, 'marks', q.marks, 'exam_style', q.exam_style,
    'accepted', to_jsonb(k.accepted), 'points', k.marking_points, 'model_answer', k.model_answer,
    'options', (select jsonb_agg(jsonb_build_array(o.body, o.is_correct) order by o.position) from revision_options o where o.question_id = q.id)
  )::text, 'UTF8')), 'hex')
  from revision_questions q join revision_topics t on t.id = q.topic_id join revision_sub_strands ss on ss.id = t.sub_strand_id
  join revision_strands st on st.id = ss.strand_id join subjects s on s.id = q.subject_id join revision_answer_keys k on k.question_id = q.id
  where q.id = p_question;
$$;

-- What goes into decisions.json. Run by hand on the practice database; the app never calls it.
create or replace function _revision_decisions() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('key', q.seed_key, 'decision', q.status, 'fingerprint', _revision_fingerprint(q.id),
    'at', to_char(q.reviewed_at at time zone 'Africa/Nairobi', 'YYYY-MM-DD'), 'by', coalesce(p.full_name, 'an administrator'), 'note', q.review_note) order by q.seed_key), '[]'::jsonb)
  from revision_questions q left join profiles p on p.id = q.reviewed_by
  where q.seed_key is not null and q.origin = 'ai' and q.status in ('approved', 'rejected');
$$;

-- p_apply false only looks. A decision is repeated only for a question still waiting here whose every word is the same;
-- a decision already made on this site is never changed.
create or replace function revision_carry_decisions(p_admin uuid, p_items jsonb, p_apply boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_item jsonb; v_q revision_questions%rowtype; v_state text; v_done int := 0; v_out jsonb := '[]'::jsonb;
begin
  if not revision_is_admin(p_admin) then raise exception 'revision:not_allowed'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 1000 then raise exception 'revision:bad_question'; end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if coalesce(v_item ->> 'decision', '') not in ('approved', 'rejected') or coalesce(v_item ->> 'fingerprint', '') = '' then
      raise exception 'revision:bad_question';
    end if;
    if p_apply then
      select * into v_q from revision_questions where seed_key = v_item ->> 'key' and origin = 'ai' for update;
    else
      select * into v_q from revision_questions where seed_key = v_item ->> 'key' and origin = 'ai';
    end if;
    v_state := case when v_q.id is null then 'missing' when v_q.status <> 'in_review' then 'decided'
                    when _revision_fingerprint(v_q.id) is distinct from v_item ->> 'fingerprint' then 'different' else 'ready' end;
    if v_state = 'ready' and p_apply then
      update revision_questions set status = v_item ->> 'decision', reviewed_by = p_admin, reviewed_at = now(), review_note = nullif(btrim(v_item ->> 'note'), '')
      where id = v_q.id;
      insert into revision_review_events (question_id, question_version, actor_id, action, note)
      values (v_q.id, v_q.version, p_admin, case v_item ->> 'decision' when 'approved' then 'approve' else 'reject' end,
              'Carried over from the practice site, where ' || coalesce(v_item ->> 'by', 'an administrator') || ' approved it on ' || coalesce(v_item ->> 'at', 'an earlier day'));
      v_done := v_done + 1;
      v_state := 'decided';
    end if;
    v_out := v_out || jsonb_build_object('key', v_item ->> 'key', 'decision', v_item ->> 'decision', 'state', v_state, 'id', v_q.id, 'prompt', v_q.prompt, 'grade_code', v_q.grade_code,
      'subject', (select name from subjects where id = v_q.subject_id), 'topic', (select name from revision_topics where id = v_q.topic_id));
  end loop;
  return jsonb_build_object('done', v_done, 'items', v_out);
end;
$$;

-- ------------------------------------------------------------
-- Papers and set assessments: writing
-- ------------------------------------------------------------
create or replace function revision_save_assessment(p_actor uuid, p_id uuid, p_data jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid := p_id; v_old revision_assessments%rowtype; v_admin boolean := revision_is_admin(p_actor);
  v_subject uuid := (p_data ->> 'subject_id')::uuid; v_grade text := p_data ->> 'grade_code';
  v_questions jsonb := coalesce(p_data -> 'question_ids', '[]'::jsonb);
begin
  perform _revision_require_manager(p_actor);
  if p_data ->> 'kind' = 'past_paper' then
    if not v_admin then raise exception 'revision:admin_only'; end if;
    if coalesce(btrim(p_data ->> 'permission_note'), '') = '' then raise exception 'revision:permission_needed'; end if;
  end if;
  if jsonb_typeof(v_questions) <> 'array' or jsonb_array_length(v_questions) not between 1 and 100 then raise exception 'revision:no_questions'; end if;
  if (select count(*) from revision_questions q where q.status = 'approved' and q.subject_id = v_subject and q.grade_code = v_grade
        and q.id in (select value::uuid from jsonb_array_elements_text(v_questions))) <> jsonb_array_length(v_questions) then
    raise exception 'revision:unapproved_questions';
  end if;
  if v_id is null then
    insert into revision_assessments (title, kind, subject_id, grade_code, duration_minutes, instructions, permission_note, created_by)
    values (btrim(p_data ->> 'title'), p_data ->> 'kind', v_subject, v_grade, (p_data ->> 'duration_minutes')::int,
            nullif(btrim(p_data ->> 'instructions'), ''), nullif(btrim(p_data ->> 'permission_note'), ''), p_actor)
    returning id into v_id;
  else
    select * into v_old from revision_assessments where id = p_id for update;
    if not found then raise exception 'revision:not_found'; end if;
    if not v_admin and (v_old.created_by is distinct from p_actor or v_old.kind = 'past_paper') then raise exception 'revision:not_allowed'; end if;
    update revision_assessments set title = btrim(p_data ->> 'title'), kind = p_data ->> 'kind', subject_id = v_subject, grade_code = v_grade,
      duration_minutes = (p_data ->> 'duration_minutes')::int, instructions = nullif(btrim(p_data ->> 'instructions'), ''),
      permission_note = nullif(btrim(p_data ->> 'permission_note'), '')
    where id = p_id;
    delete from revision_assessment_questions where assessment_id = p_id;
  end if;
  insert into revision_assessment_questions (assessment_id, question_id, position)
  select v_id, q.value::uuid, q.ordinality from jsonb_array_elements_text(v_questions) with ordinality q;
  return v_id;
end;
$$;

create or replace function revision_publish_assessment(p_actor uuid, p_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_old revision_assessments%rowtype;
begin
  perform _revision_require_manager(p_actor);
  select * into v_old from revision_assessments where id = p_id for update;
  if not found then raise exception 'revision:not_found'; end if;
  if not revision_is_admin(p_actor) and (v_old.created_by is distinct from p_actor or v_old.kind = 'past_paper') then
    raise exception 'revision:not_allowed';
  end if;
  update revision_assessments set status = case when p_on then 'published' else 'draft' end where id = p_id;
end;
$$;

-- Sets a paper for chosen students, or changes the date for ones who already have it. A teacher may choose only students
-- enrolled with them now, and only their own papers or published ones. Returns how many students have it from this call.
create or replace function revision_assign(p_actor uuid, p_assessment uuid, p_students jsonb, p_due timestamptz) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_paper revision_assessments%rowtype; v_admin boolean := revision_is_admin(p_actor); v_n int; v_ids uuid[];
begin
  perform _revision_require_manager(p_actor);
  select * into v_paper from revision_assessments where id = p_assessment;
  if not found then raise exception 'revision:not_found'; end if;
  if not v_admin and v_paper.status <> 'published' and v_paper.created_by is distinct from p_actor then raise exception 'revision:not_allowed'; end if;
  select array_agg(distinct value::uuid) into v_ids from jsonb_array_elements_text(p_students);
  if coalesce(cardinality(v_ids), 0) not between 1 and 300 then raise exception 'revision:no_students'; end if;
  if p_due is not null and p_due <= now() then raise exception 'revision:bad_date'; end if;
  if not exists (select 1 from revision_assessment_questions aq join revision_questions q on q.id = aq.question_id and q.status = 'approved'
                 where aq.assessment_id = p_assessment) then raise exception 'revision:no_questions'; end if;
  if exists (select 1 from unnest(v_ids) x(id) where not (revision_teaches(p_actor, x.id) or (v_admin and age_cleared(x.id)
             and exists (select 1 from profiles p where p.id = x.id and p.role = 'student')))) then
    raise exception 'revision:not_your_student';
  end if;
  insert into revision_assignments (assessment_id, student_id, assigned_by, due_at)
  select p_assessment, x.id, p_actor, p_due from unnest(v_ids) x(id)
  -- Someone else's choice of date for the same student stands, unless an administrator changes it.
  on conflict (assessment_id, student_id) do update set due_at = excluded.due_at, assigned_by = excluded.assigned_by
    where revision_assignments.assigned_by is not distinct from p_actor or revision_assignments.assigned_by is null or v_admin;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

create or replace function revision_unassign(p_actor uuid, p_assessment uuid, p_student uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_manager(p_actor);
  delete from revision_assignments where assessment_id = p_assessment and student_id = p_student
    and (assigned_by = p_actor or revision_is_admin(p_actor));
  if not found then raise exception 'revision:not_found'; end if;
end;
$$;

-- The students this person may set the paper for, and how those who have it are doing. The result is the first test
-- handed in after it was set: the answers are shown after that, so a later try says less.
create or replace function revision_assignment_list(p_actor uuid, p_assessment uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_paper revision_assessments%rowtype; v_admin boolean := revision_is_admin(p_actor);
begin
  perform _revision_require_manager(p_actor);
  select * into v_paper from revision_assessments where id = p_assessment;
  if not found or (not v_admin and v_paper.status <> 'published' and v_paper.created_by is distinct from p_actor) then return null; end if;
  return jsonb_build_object('title', v_paper.title, 'grade_code', v_paper.grade_code, 'published', v_paper.status = 'published', 'students', (
    select coalesce(jsonb_agg(to_jsonb(r) order by (r.assigned_at is null), (r.grade_code is distinct from v_paper.grade_code), lower(r.name), r.id), '[]'::jsonb) from (
      select p.id, p.full_name as name, sp.grade_code, g.created_at as assigned_at, g.due_at,
             (v_admin or g.assigned_by is not distinct from p_actor or g.assigned_by is null) as can_change,
             f.id as attempt_id, f.submitted_at as done_at, coalesce(g.due_at < coalesce(f.submitted_at, now()), false) as late, round(100 * f.marks_obtained / nullif(f.total_marks, 0))::int as percent
      from profiles p
      left join student_profiles sp on sp.profile_id = p.id
      left join revision_assignments g on g.assessment_id = p_assessment and g.student_id = p.id
      left join lateral (select a.id, a.submitted_at, a.marks_obtained, a.total_marks from revision_attempts a
        where a.student_id = p.id and a.assessment_id = p_assessment and a.status = 'submitted' and a.started_at >= g.created_at
        order by a.submitted_at limit 1) f on true
      where p.role = 'student' and case when v_admin then age_cleared(p.id) and (g.student_id is not null or sp.grade_code = v_paper.grade_code)
        else p.id in (select student_id from subscriptions where teacher_id = p_actor) and revision_teaches(p_actor, p.id) end
      order by (g.created_at is null), (sp.grade_code is distinct from v_paper.grade_code), lower(p.full_name), p.id limit 300) r));
end;
$$;

-- What a student has been set. Finished ones drop off after two weeks.
create or replace function revision_my_assignments(p_student uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_student(p_student);
  return (select coalesce(jsonb_agg(to_jsonb(r) order by (r.done_at is not null), r.due_at nulls last, r.title, r.id), '[]'::jsonb) from (
    select a.id, a.title, s.name as subject, a.duration_minutes as minutes, q.n as questions, q.marks, g.due_at, b.full_name as set_by,
           f.id as attempt_id, f.submitted_at as done_at, coalesce(g.due_at < coalesce(f.submitted_at, now()), false) as late,
           (select t.id from revision_attempts t where t.student_id = p_student and t.assessment_id = a.id and t.status <> 'submitted'
              and (t.deadline_at is null or t.deadline_at > now()) order by t.started_at desc limit 1) as open_id
    from revision_assignments g
    join revision_assessments a on a.id = g.assessment_id
    join subjects s on s.id = a.subject_id
    left join profiles b on b.id = g.assigned_by
    join lateral (select count(*) n, sum(q.marks) marks from revision_assessment_questions aq join revision_questions q on q.id = aq.question_id
                  where aq.assessment_id = a.id and q.status = 'approved') q on q.n > 0
    left join lateral (select t.id, t.submitted_at from revision_attempts t
      where t.student_id = p_student and t.assessment_id = a.id and t.status = 'submitted' and t.started_at >= g.created_at
      order by t.submitted_at limit 1) f on true
    where g.student_id = p_student and (f.submitted_at is null or f.submitted_at > now() - interval '14 days')
    order by (f.submitted_at is not null), g.due_at nulls last limit 50) r);
end;
$$;

-- ------------------------------------------------------------
-- Taking a test
-- ------------------------------------------------------------
create or replace function revision_start_attempt(
  p_student uuid, p_request uuid, p_mode text, p_grade text, p_subject uuid, p_topic uuid,
  p_difficulty text, p_count int, p_minutes int, p_assessment uuid
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid; v_title text; v_count int := least(greatest(coalesce(p_count, 10), 1), 50); v_minutes int := p_minutes;
  v_grade text := p_grade; v_subject uuid := p_subject; v_topic revision_topics%rowtype; v_paper revision_assessments%rowtype;
  v_n int; v_total int; v_subject_name text;
begin
  perform _revision_require_student(p_student);
  select id into v_id from revision_attempts where student_id = p_student and request_id = p_request;
  if found then return v_id; end if;

  if p_mode = 'assessment' then
    select * into v_paper from revision_assessments a where a.id = p_assessment
      and (a.status = 'published' or exists (select 1 from revision_assignments g where g.assessment_id = a.id and g.student_id = p_student));
    if not found then raise exception 'revision:not_found'; end if;
    v_grade := v_paper.grade_code; v_subject := v_paper.subject_id; v_minutes := v_paper.duration_minutes; v_title := v_paper.title;
  elsif p_mode = 'topic' then
    select * into v_topic from revision_topics where id = p_topic;
    if not found then raise exception 'revision:not_found'; end if;
    v_grade := v_topic.grade_code; v_subject := v_topic.subject_id; v_title := v_topic.name;
  elsif p_mode not in ('quick', 'random', 'timed', 'exam', 'weak') then
    raise exception 'revision:bad_mode';
  elsif p_mode in ('timed', 'exam') and (v_subject is null or v_minutes is null) then
    raise exception 'revision:bad_mode';
  end if;
  if v_minutes is not null and v_minutes not between 1 and 240 then raise exception 'revision:bad_mode'; end if;
  select name into v_subject_name from subjects where id = v_subject;
  v_title := coalesce(v_title, case p_mode
    when 'quick' then 'Quick practice' when 'random' then 'Random quiz' when 'timed' then 'Timed test'
    when 'exam' then 'Practice examination' else 'Practise again' end || coalesce(': ' || v_subject_name, ''));

  insert into revision_attempts (student_id, request_id, mode, title, grade_code, subject_id, topic_id, assessment_id, deadline_at)
  values (p_student, p_request, p_mode, v_title, v_grade, v_subject, v_topic.id, v_paper.id,
          case when v_minutes is not null then now() + make_interval(mins => v_minutes) end)
  on conflict (student_id, request_id) do nothing
  returning id into v_id;
  if v_id is null then -- the same tap arrived twice at the same moment
    select id into v_id from revision_attempts where student_id = p_student and request_id = p_request;
    return v_id;
  end if;

  with picked as (
    -- A set paper: its own questions, in its own order.
    select q.id, aq.position::bigint as rank
    from revision_assessment_questions aq join revision_questions q on q.id = aq.question_id
    where p_mode = 'assessment' and aq.assessment_id = p_assessment and q.status = 'approved'
    union all
    -- Everything else: a fresh mix, spread over the topics, with questions not seen lately first.
    select c.id, row_number() over (order by (c.weak is null), c.turn, c.shuffle)
    from (
      select q.id, w.rank as weak, random() as shuffle,
             row_number() over (partition by q.topic_id order by seen.at nulls first, random()) as turn
      from revision_questions q
      join subjects s on s.id = q.subject_id and s.active
      left join lateral (
        select max(a.started_at) as at from revision_attempt_items i join revision_attempts a on a.id = i.attempt_id
        where i.student_id = p_student and i.question_id = q.id
      ) seen on true
      left join (
        select tp.topic_id, row_number() over (order by tp.recent_percent, tp.updated_at) as rank
        from revision_topic_progress tp join revision_topics t on t.id = tp.topic_id
        where p_mode = 'weak' and tp.student_id = p_student and tp.recent_percent < 80
          and t.grade_code = v_grade and (v_subject is null or t.subject_id = v_subject)
        order by tp.recent_percent, tp.updated_at limit 3
      ) w on w.topic_id = q.topic_id
      where p_mode <> 'assessment' and q.status = 'approved' and q.grade_code = v_grade
        and (v_subject is null or q.subject_id = v_subject)
        and (p_mode <> 'topic' or q.topic_id = p_topic)
        and (p_difficulty is null or q.difficulty = p_difficulty)
        and (p_mode <> 'random' or q.kind in ('multiple_choice', 'true_false', 'fill_blank'))
        and (p_mode <> 'quick' or q.kind <> 'long_answer')
    ) c
    order by 2
    limit case when p_mode = 'assessment' then 100 else v_count end
  )
  insert into revision_attempt_items (attempt_id, student_id, position, question_id, topic_id, marks, question, answer_key)
  select v_id, p_student,
         row_number() over (order by case when p_mode = 'exam'
           then array_position(array['multiple_choice', 'true_false', 'fill_blank', 'short_answer', 'long_answer'], q.kind) else 0 end, p.rank),
         q.id, q.topic_id, q.marks,
         jsonb_build_object('kind', q.kind, 'difficulty', q.difficulty, 'prompt', q.prompt, 'figure', q.figure, 'origin', q.origin,
           'source', case when q.origin = 'official' then q.source_note end, 'topic', t.name, 'subject', s.name,
           -- Multiple-choice options are shuffled for every test; true/false keeps its order.
           'options', (select jsonb_agg(jsonb_build_object('id', o.id, 'text', o.body)
                         order by case when q.kind = 'multiple_choice' then random() else o.position end)
                       from revision_options o where o.question_id = q.id)),
         jsonb_build_object('option', (select o.id from revision_options o where o.question_id = q.id and o.is_correct),
           'accepted', to_jsonb(k.accepted), 'points', k.marking_points, 'model_answer', k.model_answer,
           'explanation', q.explanation, 'common_mistake', q.common_mistake)
  from picked p
  join revision_questions q on q.id = p.id
  join revision_topics t on t.id = q.topic_id
  join subjects s on s.id = q.subject_id
  join revision_answer_keys k on k.question_id = q.id;

  select count(*), coalesce(sum(marks), 0) into v_n, v_total from revision_attempt_items where attempt_id = v_id;
  if v_n = 0 then raise exception 'revision:no_questions'; end if; -- undoes the empty test too
  update revision_attempts set question_count = v_n, total_marks = v_total,
    -- Fewer questions in the bank than asked for: the time shrinks to match.
    deadline_at = case when p_mode in ('timed', 'exam') and v_n < v_count
      then started_at + make_interval(mins => greatest(3, ceil(v_minutes::numeric * v_n / v_count)::int)) else deadline_at end
  where id = v_id;
  return v_id;
end;
$$;

-- The test as its own student may see it: the answer key and marks only once it is submitted.
create or replace function _revision_attempt_json(p_attempt uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select to_jsonb(a) - 'student_id' - 'request_id' || jsonb_build_object(
    'now', now(),
    'items', (select jsonb_agg(
        jsonb_build_object('position', i.position, 'marks', i.marks, 'question', i.question, 'response', i.response)
        || case when a.status = 'submitted' then jsonb_build_object('id', i.id, 'answer_key', i.answer_key, 'outcome', i.outcome,
             'marks_awarded', i.marks_awarded, 'feedback', i.feedback, 'needs_review', i.needs_review,
             'marked_by_teacher', i.marked_by is not null) else '{}'::jsonb end
        order by i.position) from revision_attempt_items i where i.attempt_id = a.id))
  from revision_attempts a where a.id = p_attempt;
$$;

create or replace function revision_get_attempt(p_student uuid, p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_student(p_student);
  if not exists (select 1 from revision_attempts where id = p_attempt and student_id = p_student) then return null; end if;
  return _revision_attempt_json(p_attempt);
end;
$$;

-- p_response: {"option": id} or {"text": "..."}; null clears the answer.
create or replace function revision_save_answer(p_student uuid, p_attempt uuid, p_position int, p_response jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_a revision_attempts%rowtype; v_q jsonb;
begin
  perform _revision_require_student(p_student);
  -- Share lock: closing the test waits for this answer, and no answer can arrive after it is closed.
  select * into v_a from revision_attempts where id = p_attempt and student_id = p_student for share;
  if not found then raise exception 'revision:not_found'; end if;
  if v_a.status <> 'in_progress' then raise exception 'revision:already_submitted'; end if;
  if v_a.deadline_at is not null and clock_timestamp() > v_a.deadline_at + interval '5 seconds' then raise exception 'revision:time_up'; end if;
  select question into v_q from revision_attempt_items where attempt_id = p_attempt and position = p_position;
  if not found then raise exception 'revision:not_found'; end if;
  if p_response is not null then
    if v_q ->> 'kind' in ('multiple_choice', 'true_false') then
      if not exists (select 1 from jsonb_array_elements(v_q -> 'options') o where o.value ->> 'id' = p_response ->> 'option') then
        raise exception 'revision:bad_answer';
      end if;
      p_response := jsonb_build_object('option', p_response ->> 'option');
    else
      if jsonb_typeof(p_response -> 'text') is distinct from 'string' or char_length(p_response ->> 'text') > 5000 then
        raise exception 'revision:bad_answer';
      end if;
      p_response := case when btrim(p_response ->> 'text') = '' then null else jsonb_build_object('text', p_response ->> 'text') end;
    end if;
  end if;
  update revision_attempt_items set response = p_response, answered_at = case when p_response is null then null else now() end
  where attempt_id = p_attempt and position = p_position;
end;
$$;

-- Closes the test (no more answers) and hands the server what it needs to mark it. Null if already marked.
create or replace function revision_close_attempt(p_student uuid, p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_a revision_attempts%rowtype;
begin
  perform _revision_require_student(p_student);
  select * into v_a from revision_attempts where id = p_attempt and student_id = p_student for update;
  if not found then raise exception 'revision:not_found'; end if;
  if v_a.status = 'submitted' then return null; end if;
  if v_a.status = 'in_progress' then
    update revision_attempts set status = 'marking',
      submitted_at = least(clock_timestamp(), coalesce(v_a.deadline_at, 'infinity')),
      auto_submitted = v_a.deadline_at is not null and clock_timestamp() >= v_a.deadline_at,
      seconds_taken = extract(epoch from least(clock_timestamp(), coalesce(v_a.deadline_at, 'infinity')) - v_a.started_at)::int
    where id = p_attempt;
  end if;
  return (select jsonb_agg(jsonb_build_object('position', position, 'marks', marks, 'kind', question ->> 'kind',
            'prompt', question ->> 'prompt', 'response', response, 'answer_key', answer_key) order by position)
          from revision_attempt_items where attempt_id = p_attempt);
end;
$$;

create or replace function _revision_total_attempt(p_attempt uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  update revision_attempts a set
    marks_obtained = t.got, correct_count = t.correct, partial_count = t.partial, incorrect_count = t.incorrect,
    unanswered_count = t.unanswered, review_count = t.review
  from (
    select coalesce(sum(marks_awarded), 0) got, count(*) filter (where outcome = 'correct') correct,
           count(*) filter (where outcome = 'partial') partial, count(*) filter (where outcome = 'incorrect') incorrect,
           count(*) filter (where outcome = 'unanswered') unanswered, count(*) filter (where needs_review) review
    from revision_attempt_items where attempt_id = p_attempt
  ) t where a.id = p_attempt;
$$;

create or replace function _revision_refresh_topics(p_student uuid, p_topics uuid[]) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into revision_topic_progress (student_id, topic_id, answered, recent_percent, level, updated_at)
  select p_student, x.topic_id, x.answered, x.pct,
         case when x.answered >= 5 and x.pct >= 80 then 'mastered' when x.pct < 50 then 'revise' else 'learning' end, now()
  from (
    select r.topic_id, max(r.answered) as answered,
           round(100 * sum(r.marks_awarded) / sum(r.marks))::int as pct
    from (
      select i.topic_id, i.marks, i.marks_awarded,
             count(*) over (partition by i.topic_id) as answered,
             row_number() over (partition by i.topic_id order by a.submitted_at desc, i.position desc) as recent
      from revision_attempt_items i join revision_attempts a on a.id = i.attempt_id
      where i.student_id = p_student and i.topic_id = any (p_topics) and a.status = 'submitted'
    ) r where r.recent <= 10 group by r.topic_id
  ) x
  on conflict (student_id, topic_id) do update set
    answered = excluded.answered, recent_percent = excluded.recent_percent, level = excluded.level, updated_at = excluded.updated_at;
$$;

-- p_marks: [{"position","outcome","marks","feedback","review"}], one for every question.
create or replace function revision_finish_attempt(p_student uuid, p_attempt uuid, p_marks jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_a revision_attempts%rowtype; v_n int;
begin
  select * into v_a from revision_attempts where id = p_attempt and student_id = p_student for update;
  if not found then raise exception 'revision:not_found'; end if;
  if v_a.status = 'submitted' then return; end if; -- sent twice: the first result stands
  if v_a.status <> 'marking' then raise exception 'revision:not_closed'; end if;
  update revision_attempt_items i set
    outcome = m.value ->> 'outcome', marks_awarded = (m.value ->> 'marks')::numeric, first_marks = (m.value ->> 'marks')::numeric,
    feedback = m.value ->> 'feedback', needs_review = coalesce((m.value ->> 'review')::boolean, false), marked_at = now()
  from jsonb_array_elements(p_marks) m
  where i.attempt_id = p_attempt and i.position = (m.value ->> 'position')::int;
  get diagnostics v_n = row_count;
  if v_n <> v_a.question_count or exists (select 1 from revision_attempt_items where attempt_id = p_attempt and (outcome is null or marks_awarded is null)) then
    raise exception 'revision:not_closed';
  end if;
  update revision_attempts set status = 'submitted' where id = p_attempt;
  perform _revision_total_attempt(p_attempt);
  perform _revision_refresh_topics(p_student, (select array_agg(distinct topic_id) from revision_attempt_items where attempt_id = p_attempt));
end;
$$;

-- ------------------------------------------------------------
-- What a student sees
-- ------------------------------------------------------------
create or replace function revision_catalogue(p_grade text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'color', s.color, 'pathway', s.pathway,
           'topics', coalesce(q.topics, 0), 'questions', coalesce(q.questions, 0)) order by s.order_index, s.name), '[]'::jsonb)
  from subjects s
  left join (select subject_id, count(distinct topic_id) topics, count(*) questions from revision_questions
             where status = 'approved' and grade_code = p_grade group by subject_id) q on q.subject_id = s.id
  where s.active and s.level = education_level_for_grade(p_grade);
$$;

create or replace function revision_topic_list(p_grade text, p_subject uuid, p_student uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'subject_id', s.id, 'subject', s.name,
           'strand', st.name, 'sub_strand', ss.name, 'questions', q.n,
           'outcomes', (select coalesce(jsonb_agg(o.description order by o.order_index), '[]'::jsonb) from revision_outcomes o where o.topic_id = t.id),
           'percent', p.recent_percent, 'level', p.level)
         order by s.order_index, st.order_index, ss.order_index, t.order_index), '[]'::jsonb)
  from revision_topics t
  join subjects s on s.id = t.subject_id and s.active
  join revision_sub_strands ss on ss.id = t.sub_strand_id
  join revision_strands st on st.id = ss.strand_id
  join lateral (select count(*) n from revision_questions q where q.topic_id = t.id and q.status = 'approved') q on q.n > 0
  left join revision_topic_progress p on p.topic_id = t.id and p.student_id = p_student
  where t.grade_code = p_grade and (p_subject is null or t.subject_id = p_subject);
$$;

create or replace function revision_papers(p_grade text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'kind', a.kind, 'subject', s.name, 'minutes', a.duration_minutes,
           'instructions', a.instructions, 'permission', case when a.kind = 'past_paper' then a.permission_note end,
           'questions', q.n, 'marks', q.marks) order by s.order_index, a.created_at desc), '[]'::jsonb)
  from revision_assessments a
  join subjects s on s.id = a.subject_id and s.active
  join lateral (select count(*) n, sum(q.marks) marks from revision_assessment_questions aq join revision_questions q on q.id = aq.question_id
                where aq.assessment_id = a.id and q.status = 'approved') q on q.n > 0
  where a.status = 'published' and a.grade_code = p_grade;
$$;

create or replace function _revision_student_json(p_student uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'tests', (select count(*) from revision_attempts where student_id = p_student and status = 'submitted'),
    'average', (select round(avg(100 * marks_obtained / nullif(total_marks, 0)))::int from revision_attempts where student_id = p_student and status = 'submitted'),
    'questions', (select count(*) from revision_attempt_items i join revision_attempts a on a.id = i.attempt_id
                  where a.student_id = p_student and a.status = 'submitted' and i.outcome <> 'unanswered'),
    'subjects', (select coalesce(jsonb_agg(x order by x ->> 'name'), '[]'::jsonb) from (
        select jsonb_build_object('id', s.id, 'name', s.name, 'color', s.color, 'percent', round(avg(p.recent_percent))::int,
                 'topics', count(*), 'mastered', count(*) filter (where p.level = 'mastered')) x
        from revision_topic_progress p join revision_topics t on t.id = p.topic_id join subjects s on s.id = t.subject_id
        where p.student_id = p_student group by s.id) y),
    'topics', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'subject', s.name, 'grade', t.grade_code,
                 'percent', p.recent_percent, 'level', p.level, 'answered', p.answered) order by p.recent_percent, t.name), '[]'::jsonb)
        from revision_topic_progress p join revision_topics t on t.id = p.topic_id join subjects s on s.id = t.subject_id where p.student_id = p_student),
    'recent', (select coalesce(jsonb_agg(to_jsonb(r) order by r.submitted_at desc), '[]'::jsonb) from (
        select id, title, mode, submitted_at, total_marks, marks_obtained, review_count from revision_attempts
        where student_id = p_student and status = 'submitted' order by submitted_at desc limit 10) r)
  );
$$;

create or replace function revision_my_progress(p_student uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_student(p_student);
  return _revision_student_json(p_student) || jsonb_build_object('unfinished', (
    select coalesce(jsonb_agg(to_jsonb(r) order by r.started_at desc), '[]'::jsonb) from (
      select a.id, a.title, a.started_at, a.deadline_at, a.status, a.question_count,
             (select count(*) from revision_attempt_items i where i.attempt_id = a.id and i.response is not null) as answered,
             (a.status = 'marking' or a.deadline_at < now()) as expired
      from revision_attempts a where a.student_id = p_student and a.status <> 'submitted' order by a.started_at desc limit 10) r));
end;
$$;

create or replace function revision_my_results(p_student uuid, p_limit int, p_offset int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_student(p_student);
  return (select coalesce(jsonb_agg(to_jsonb(r) order by r.submitted_at desc, r.id), '[]'::jsonb) from (
    select id, title, mode, submitted_at, seconds_taken, question_count, total_marks, marks_obtained, review_count
    from revision_attempts where student_id = p_student and status = 'submitted'
    order by submitted_at desc, id limit least(p_limit, 50) offset greatest(p_offset, 0)) r);
end;
$$;

-- ------------------------------------------------------------
-- What teachers and administrators see
-- ------------------------------------------------------------
create or replace function revision_marking_queue(p_actor uuid, p_limit int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_all boolean := revision_can_manage(p_actor); v_admin boolean := revision_is_admin(p_actor);
begin
  if not v_all and not revision_is_teacher(p_actor) then raise exception 'revision:not_allowed'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(r) order by r.marked_at, r.id), '[]'::jsonb) from (
    select i.id, i.marked_at, i.marks, i.marks_awarded, i.feedback, i.question, i.answer_key, i.response, a.grade_code,
           -- Named only for the student's own teacher or an administrator.
           case when v_admin or revision_teaches(p_actor, i.student_id) then p.full_name end as student_name
    from revision_attempt_items i
    join revision_attempts a on a.id = i.attempt_id and a.status = 'submitted'
    join profiles p on p.id = i.student_id
    where i.needs_review and (v_all or revision_teaches(p_actor, i.student_id))
    order by i.marked_at, i.id limit least(p_limit, 50)) r);
end;
$$;

-- Changes the marks of one answer, from the marking list or from the student's test. Written answers and filled blanks:
-- the student's own teacher, or an administrator. A chosen option: only an administrator, for a question that was wrong.
-- Teachers with question access may also do the first check of any written answer in the marking list.
create or replace function revision_mark_answer(p_actor uuid, p_item uuid, p_marks numeric, p_feedback text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_i revision_attempt_items%rowtype;
begin
  select i.* into v_i from revision_attempt_items i join revision_attempts a on a.id = i.attempt_id and a.status = 'submitted' where i.id = p_item for update of i;
  if not found or not (revision_is_admin(p_actor) or revision_teaches(p_actor, v_i.student_id) or (v_i.needs_review and revision_can_manage(p_actor))) then
    raise exception 'revision:not_found';
  end if;
  if v_i.outcome = 'unanswered' then raise exception 'revision:not_found'; end if;
  if v_i.question ->> 'kind' in ('multiple_choice', 'true_false') and not revision_is_admin(p_actor) then raise exception 'revision:admin_marks'; end if;
  if p_marks is null or p_marks < 0 or p_marks > v_i.marks then raise exception 'revision:bad_marks'; end if;
  if char_length(p_feedback) > 2000 then raise exception 'revision:bad_answer'; end if;
  update revision_attempt_items set marks_awarded = p_marks, feedback = coalesce(nullif(btrim(p_feedback), ''), feedback), needs_review = false,
    marked_by = p_actor, marked_at = now(),
    outcome = case when p_marks >= v_i.marks then 'correct' when p_marks > 0 then 'partial' else 'incorrect' end
  where id = p_item;
  perform _revision_total_attempt(v_i.attempt_id);
  if v_i.topic_id is not null then perform _revision_refresh_topics(v_i.student_id, array[v_i.topic_id]); end if;
end;
$$;

-- Which topics are hard, and the wrong answers chosen most. Totals only, never names. A teacher sees a
-- percentage only when at least 3 students are behind it, so it cannot point at one child.
create or replace function revision_insights(p_actor uuid, p_grade text, p_subject uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_min int := case when revision_is_admin(p_actor) then 1 else 3 end;
begin
  if not revision_is_admin(p_actor) and not revision_is_teacher(p_actor) then raise exception 'revision:not_allowed'; end if;
  return jsonb_build_object(
    'topics', (select coalesce(jsonb_agg(to_jsonb(x) order by x.percent nulls last, x.name), '[]'::jsonb) from (
      select t.id, t.name, s.name as subject, count(distinct i.student_id) as students, count(*) as answers,
             case when count(distinct i.student_id) >= v_min then round(100 * sum(i.marks_awarded) / sum(i.marks))::int end as percent
      from revision_topics t join subjects s on s.id = t.subject_id
      join revision_attempt_items i on i.topic_id = t.id and i.outcome is not null
      where t.grade_code = p_grade and (p_subject is null or t.subject_id = p_subject)
      group by t.id, s.name) x),
    'questions', (select coalesce(jsonb_agg(to_jsonb(x) order by x.percent, x.id), '[]'::jsonb) from (
      select q.id, q.prompt, t.name as topic, count(distinct i.student_id) as students,
             round(100 * sum(i.marks_awarded) / sum(i.marks))::int as percent, q.common_mistake,
             (select o.body from revision_attempt_items w join revision_options o on o.id = (w.response ->> 'option')::uuid
              where w.question_id = q.id and w.outcome = 'incorrect' group by o.id, o.body order by count(*) desc, o.id limit 1) as wrong_choice
      from revision_questions q join revision_topics t on t.id = q.topic_id
      join revision_attempt_items i on i.question_id = q.id and i.outcome is not null
      where q.grade_code = p_grade and (p_subject is null or q.subject_id = p_subject)
      group by q.id, t.name
      having count(distinct i.student_id) >= v_min and sum(i.marks_awarded) < 0.6 * sum(i.marks)
      order by sum(i.marks_awarded) / sum(i.marks), q.id limit 15) x));
end;
$$;

create or replace function revision_students(p_actor uuid, p_limit int, p_offset int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_admin boolean := revision_is_admin(p_actor);
begin
  if not v_admin and not revision_is_teacher(p_actor) then raise exception 'revision:not_allowed'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(r) order by lower(r.name), r.id), '[]'::jsonb) from (
    select p.id, p.full_name as name, sp.grade_code, count(*) as tests,
           round(avg(100 * a.marks_obtained / nullif(a.total_marks, 0)))::int as average, max(a.submitted_at) as last_at
    from revision_attempts a join profiles p on p.id = a.student_id left join student_profiles sp on sp.profile_id = p.id
    where a.status = 'submitted' and (v_admin or (
      a.student_id in (select student_id from subscriptions where teacher_id = p_actor) and revision_teaches(p_actor, a.student_id)))
    group by p.id, sp.grade_code order by lower(p.full_name), p.id limit least(p_limit, 100) offset greatest(p_offset, 0)) r);
end;
$$;

create or replace function revision_student_report(p_actor uuid, p_student uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not (revision_is_admin(p_actor) or revision_teaches(p_actor, p_student)) then return null; end if;
  return (select _revision_student_json(p_student) || jsonb_build_object('name', p.full_name) from profiles p where p.id = p_student and p.role = 'student');
end;
$$;

-- One finished test with every answer, for the student's own teacher or an administrator. Null for anyone else.
create or replace function revision_staff_attempt(p_actor uuid, p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_student uuid;
begin
  select student_id into v_student from revision_attempts where id = p_attempt and status = 'submitted';
  if v_student is null or not (revision_is_admin(p_actor) or revision_teaches(p_actor, v_student)) then return null; end if;
  return _revision_attempt_json(p_attempt) || jsonb_build_object('student_id', v_student, 'student_name', (select full_name from profiles where id = v_student),
    -- Only answers whose marks a person has changed: what the computer gave, and who changed it.
    'changes', (select coalesce(jsonb_agg(jsonb_build_object('position', i.position, 'first_marks', i.first_marks, 'by', p.full_name, 'at', i.marked_at) order by i.position), '[]'::jsonb)
                from revision_attempt_items i join profiles p on p.id = i.marked_by where i.attempt_id = p_attempt));
end;
$$;

-- ------------------------------------------------------------
-- AI question writer: monthly limit
-- ------------------------------------------------------------
create or replace function revision_ai_start(p_admin uuid, p_topic uuid, p_count int, p_monthly_limit int) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if not revision_is_admin(p_admin) then raise exception 'revision:not_allowed'; end if;
  perform pg_advisory_xact_lock(hashtext('revision_ai_jobs'));
  -- Failed requests count too: they may still have cost money.
  if p_count + coalesce((select sum(question_count) from revision_ai_jobs
      where created_at >= date_trunc('month', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi'), 0) > p_monthly_limit then
    raise exception 'revision:ai_limit';
  end if;
  insert into revision_ai_jobs (requested_by, topic_id, question_count) values (p_admin, p_topic, p_count) returning id into v_id;
  return v_id;
end;
$$;

create or replace function revision_ai_finish(p_job uuid, p_status text, p_added int, p_model text, p_input int, p_output int, p_error text) returns void
language sql security definer set search_path = public, pg_temp as $$
  update revision_ai_jobs set status = p_status, added = p_added, model = p_model, input_tokens = p_input, output_tokens = p_output,
    error = left(p_error, 500), finished_at = now() where id = p_job;
$$;

-- ------------------------------------------------------------
-- Managing the question bank: reading
-- ------------------------------------------------------------
create or replace function _revision_question_json(p_question uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', q.id, 'version', q.version, 'topic_id', q.topic_id, 'topic', t.name, 'subject_id', q.subject_id,
    'subject', s.name, 'grade_code', q.grade_code, 'kind', q.kind, 'difficulty', q.difficulty, 'prompt', q.prompt, 'figure', q.figure,
    'explanation', q.explanation, 'common_mistake', q.common_mistake, 'marks', q.marks, 'exam_style', q.exam_style, 'origin', q.origin,
    'source_note', q.source_note, 'status', q.status, 'ai_check', q.ai_check, 'review_note', q.review_note, 'reviewed_at', q.reviewed_at,
    'created_by', q.created_by, 'accepted', to_jsonb(k.accepted), 'points', k.marking_points, 'model_answer', k.model_answer,
    'options', (select coalesce(jsonb_agg(jsonb_build_object('text', o.body, 'correct', o.is_correct) order by o.position), '[]'::jsonb)
                from revision_options o where o.question_id = q.id))
  from revision_questions q join revision_topics t on t.id = q.topic_id join subjects s on s.id = q.subject_id
  join revision_answer_keys k on k.question_id = q.id
  where q.id = p_question;
$$;

create or replace function revision_manage_home(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_manage boolean := revision_can_manage(p_actor);
begin
  if not revision_is_admin(p_actor) and not revision_is_teacher(p_actor) then raise exception 'revision:not_allowed'; end if;
  return jsonb_build_object('admin', revision_is_admin(p_actor), 'manage', v_manage,
    'counts', case when v_manage then (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from revision_questions group by status) c) end,
    'to_mark', (select count(*) from revision_attempt_items i where i.needs_review and (v_manage or revision_teaches(p_actor, i.student_id))));
end;
$$;

create or replace function revision_question_list(p_actor uuid, p_status text, p_grade text, p_subject uuid, p_topic uuid, p_origin text,
  p_search text, p_limit int, p_offset int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_like text := '%' || replace(replace(replace(btrim(p_search), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  perform _revision_require_manager(p_actor);
  return (
    with found as (
      select q.id, q.grade_code, q.subject_id, q.topic_id, q.created_at from revision_questions q
      where (p_status is null or q.status = p_status) and (p_grade is null or q.grade_code = p_grade)
        and (p_subject is null or q.subject_id = p_subject) and (p_topic is null or q.topic_id = p_topic)
        and (p_origin is null or q.origin = p_origin) and (coalesce(btrim(p_search), '') = '' or q.prompt ilike v_like)
    ), page as (select * from found order by grade_code, subject_id, topic_id, created_at, id limit least(p_limit, 500) offset greatest(p_offset, 0))
    select jsonb_build_object('total', (select count(*) from found),
      'items', (select coalesce(jsonb_agg(_revision_question_json(id) order by grade_code, subject_id, topic_id, created_at, id), '[]'::jsonb) from page)));
end;
$$;

create or replace function revision_question(p_actor uuid, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_manager(p_actor);
  return _revision_question_json(p_id) || jsonb_build_object('history', (
    select coalesce(jsonb_agg(jsonb_build_object('action', e.action, 'at', e.created_at, 'by', p.full_name, 'note', e.note) order by e.id desc), '[]'::jsonb)
    from revision_review_events e left join profiles p on p.id = e.actor_id where e.question_id = p_id));
end;
$$;

create or replace function revision_manage_topics(p_actor uuid, p_grade text, p_subject uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_manager(p_actor);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'subject_id', s.id, 'subject', s.name, 'grade_code', t.grade_code,
            'strand', st.name, 'sub_strand', ss.name,
            'outcomes', (select coalesce(jsonb_agg(o.description order by o.order_index), '[]'::jsonb) from revision_outcomes o where o.topic_id = t.id),
            'approved', c.approved, 'waiting', c.waiting) order by t.grade_code, s.order_index, st.order_index, ss.order_index, t.order_index), '[]'::jsonb)
    from revision_topics t join subjects s on s.id = t.subject_id
    join revision_sub_strands ss on ss.id = t.sub_strand_id join revision_strands st on st.id = ss.strand_id
    join lateral (select count(*) filter (where status = 'approved') approved, count(*) filter (where status = 'in_review') waiting
                  from revision_questions q where q.topic_id = t.id) c on true
    where (p_grade is null or t.grade_code = p_grade) and (p_subject is null or t.subject_id = p_subject));
end;
$$;

create or replace function revision_manage_assessments(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_manager(p_actor);
  return (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id), '[]'::jsonb) from (
    select a.id, a.title, a.kind, a.status, a.grade_code, s.name as subject, a.duration_minutes, a.created_at,
           (revision_is_admin(p_actor) or (a.created_by = p_actor and a.kind <> 'past_paper')) as can_edit,
           (revision_is_admin(p_actor) or a.created_by = p_actor or a.status = 'published') as can_assign,
           (select count(*) from revision_assignments g where g.assessment_id = a.id and (g.assigned_by = p_actor or revision_is_admin(p_actor))) as assigned,
           (select count(*) from revision_assessment_questions aq join revision_questions q on q.id = aq.question_id and q.status = 'approved'
            where aq.assessment_id = a.id) as questions,
           (select count(*) from revision_attempts t where t.assessment_id = a.id and t.status = 'submitted') as taken
    from revision_assessments a join subjects s on s.id = a.subject_id order by a.created_at desc, a.id limit 200) r);
end;
$$;

create or replace function revision_assessment(p_actor uuid, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_manager(p_actor);
  return (select to_jsonb(a) || jsonb_build_object('question_ids', (select coalesce(jsonb_agg(aq.question_id order by aq.position), '[]'::jsonb)
            from revision_assessment_questions aq join revision_questions q on q.id = aq.question_id and q.status = 'approved' where aq.assessment_id = a.id))
          from revision_assessments a where a.id = p_id);
end;
$$;

create or replace function revision_editor_list(p_admin uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not revision_is_admin(p_admin) then raise exception 'revision:not_allowed'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'specialty', t.specialty, 'on', e.teacher_id is not null) order by lower(p.full_name)), '[]'::jsonb)
    from teacher_profiles t join profiles p on p.id = t.profile_id and p.role = 'teacher' left join revision_editors e on e.teacher_id = p.id
    where t.approved);
end;
$$;

-- ------------------------------------------------------------
-- Account deletion (both paths; the "scrub" path keeps the profile row, so nothing would cascade)
-- ------------------------------------------------------------
create or replace function delete_user_revision(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from revision_attempts where student_id = p_user;
  delete from revision_topic_progress where student_id = p_user;
  delete from revision_editors where teacher_id = p_user;
  delete from revision_assignments where student_id = p_user;
  update revision_assignments set assigned_by = null where assigned_by = p_user;
  update revision_questions set created_by = null where created_by = p_user;
  update revision_questions set reviewed_by = null where reviewed_by = p_user;
  update revision_review_events set actor_id = null where actor_id = p_user;
  update revision_assessments set created_by = null where created_by = p_user;
  update revision_attempt_items set marked_by = null where marked_by = p_user;
  update revision_ai_jobs set requested_by = null where requested_by = p_user;
end;
$$;

-- ------------------------------------------------------------
-- Pictures for questions: anyone can view one, only the server can add one
-- ------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('revision-images', 'revision-images', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Pictures the server may delete: no question shows them, and no student's test does either (a finished test keeps
-- its own copy of each question). A week's wait leaves time to finish a question whose picture was just uploaded.
create or replace function revision_unused_pictures() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x.name), '[]'::jsonb) from (
    select o.name from storage.objects o
    where o.bucket_id = 'revision-images' and o.created_at < now() - interval '7 days'
      and not exists (select 1 from revision_questions q where q.figure ->> 'path' = o.name)
      and not exists (select 1 from revision_attempt_items i where i.question #>> '{figure,path}' = o.name)
    order by o.created_at limit 100) x;
$$;

-- ------------------------------------------------------------
-- Nobody but the server
-- ------------------------------------------------------------
do $$
declare r record;
begin
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'revision\_%' loop
    execute format('alter table public.%I enable row level security', r.relname);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', r.relname);
    execute format('grant select, insert, update, delete on public.%I to service_role', r.relname);
  end loop;
  for r in select p.oid::regprocedure as sig, p.proname, p.prorettype = 'trigger'::regtype as is_trigger from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'revision\_%' or p.proname like '\_revision\_%' or p.proname = 'delete_user_revision') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
    if r.is_trigger or r.proname like '\_revision\_%' then
      execute format('revoke all on function %s from service_role', r.sig);
    else
      execute format('grant execute on function %s to service_role', r.sig);
    end if;
  end loop;
end;
$$;

-- ############################################################################
-- ## migrations/0039_revision_mixed_quizzes.sql
-- ############################################################################
-- A mixed test ("All subjects mixed") leaves out religious education, so a child who studies CRE is not given IRE
-- questions, or the other way round. Choosing the subject or one of its topics works as before.
-- One function changes, by one condition. No table, saved test or question changes.

create or replace function revision_start_attempt(
  p_student uuid, p_request uuid, p_mode text, p_grade text, p_subject uuid, p_topic uuid,
  p_difficulty text, p_count int, p_minutes int, p_assessment uuid
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid; v_title text; v_count int := least(greatest(coalesce(p_count, 10), 1), 50); v_minutes int := p_minutes;
  v_grade text := p_grade; v_subject uuid := p_subject; v_topic revision_topics%rowtype; v_paper revision_assessments%rowtype;
  v_n int; v_total int; v_subject_name text;
begin
  perform _revision_require_student(p_student);
  select id into v_id from revision_attempts where student_id = p_student and request_id = p_request;
  if found then return v_id; end if;

  if p_mode = 'assessment' then
    select * into v_paper from revision_assessments a where a.id = p_assessment
      and (a.status = 'published' or exists (select 1 from revision_assignments g where g.assessment_id = a.id and g.student_id = p_student));
    if not found then raise exception 'revision:not_found'; end if;
    v_grade := v_paper.grade_code; v_subject := v_paper.subject_id; v_minutes := v_paper.duration_minutes; v_title := v_paper.title;
  elsif p_mode = 'topic' then
    select * into v_topic from revision_topics where id = p_topic;
    if not found then raise exception 'revision:not_found'; end if;
    v_grade := v_topic.grade_code; v_subject := v_topic.subject_id; v_title := v_topic.name;
  elsif p_mode not in ('quick', 'random', 'timed', 'exam', 'weak') then
    raise exception 'revision:bad_mode';
  elsif p_mode in ('timed', 'exam') and (v_subject is null or v_minutes is null) then
    raise exception 'revision:bad_mode';
  end if;
  if v_minutes is not null and v_minutes not between 1 and 240 then raise exception 'revision:bad_mode'; end if;
  select name into v_subject_name from subjects where id = v_subject;
  v_title := coalesce(v_title, case p_mode
    when 'quick' then 'Quick practice' when 'random' then 'Random quiz' when 'timed' then 'Timed test'
    when 'exam' then 'Practice examination' else 'Practise again' end || coalesce(': ' || v_subject_name, ''));

  insert into revision_attempts (student_id, request_id, mode, title, grade_code, subject_id, topic_id, assessment_id, deadline_at)
  values (p_student, p_request, p_mode, v_title, v_grade, v_subject, v_topic.id, v_paper.id,
          case when v_minutes is not null then now() + make_interval(mins => v_minutes) end)
  on conflict (student_id, request_id) do nothing
  returning id into v_id;
  if v_id is null then -- the same tap arrived twice at the same moment
    select id into v_id from revision_attempts where student_id = p_student and request_id = p_request;
    return v_id;
  end if;

  with picked as (
    -- A set paper: its own questions, in its own order.
    select q.id, aq.position::bigint as rank
    from revision_assessment_questions aq join revision_questions q on q.id = aq.question_id
    where p_mode = 'assessment' and aq.assessment_id = p_assessment and q.status = 'approved'
    union all
    -- Everything else: a fresh mix, spread over the topics, with questions not seen lately first.
    select c.id, row_number() over (order by (c.weak is null), c.turn, c.shuffle)
    from (
      select q.id, w.rank as weak, random() as shuffle,
             row_number() over (partition by q.topic_id order by seen.at nulls first, random()) as turn
      from revision_questions q
      join subjects s on s.id = q.subject_id and s.active
      left join lateral (
        select max(a.started_at) as at from revision_attempt_items i join revision_attempts a on a.id = i.attempt_id
        where i.student_id = p_student and i.question_id = q.id
      ) seen on true
      left join (
        select tp.topic_id, row_number() over (order by tp.recent_percent, tp.updated_at) as rank
        from revision_topic_progress tp join revision_topics t on t.id = tp.topic_id
        where p_mode = 'weak' and tp.student_id = p_student and tp.recent_percent < 80
          and t.grade_code = v_grade and (v_subject is null or t.subject_id = v_subject)
        order by tp.recent_percent, tp.updated_at limit 3
      ) w on w.topic_id = q.topic_id
      where p_mode <> 'assessment' and q.status = 'approved' and q.grade_code = v_grade
        and (v_subject is null or q.subject_id = v_subject)
        -- With no subject chosen, CRE and IRE stay out, except a weak topic this student has already practised.
        and (v_subject is not null or s.name not ilike '%religious%' or w.topic_id is not null)
        and (p_mode <> 'topic' or q.topic_id = p_topic)
        and (p_difficulty is null or q.difficulty = p_difficulty)
        and (p_mode <> 'random' or q.kind in ('multiple_choice', 'true_false', 'fill_blank'))
        and (p_mode <> 'quick' or q.kind <> 'long_answer')
    ) c
    order by 2
    limit case when p_mode = 'assessment' then 100 else v_count end
  )
  insert into revision_attempt_items (attempt_id, student_id, position, question_id, topic_id, marks, question, answer_key)
  select v_id, p_student,
         row_number() over (order by case when p_mode = 'exam'
           then array_position(array['multiple_choice', 'true_false', 'fill_blank', 'short_answer', 'long_answer'], q.kind) else 0 end, p.rank),
         q.id, q.topic_id, q.marks,
         jsonb_build_object('kind', q.kind, 'difficulty', q.difficulty, 'prompt', q.prompt, 'figure', q.figure, 'origin', q.origin,
           'source', case when q.origin = 'official' then q.source_note end, 'topic', t.name, 'subject', s.name,
           -- Multiple-choice options are shuffled for every test; true/false keeps its order.
           'options', (select jsonb_agg(jsonb_build_object('id', o.id, 'text', o.body)
                         order by case when q.kind = 'multiple_choice' then random() else o.position end)
                       from revision_options o where o.question_id = q.id)),
         jsonb_build_object('option', (select o.id from revision_options o where o.question_id = q.id and o.is_correct),
           'accepted', to_jsonb(k.accepted), 'points', k.marking_points, 'model_answer', k.model_answer,
           'explanation', q.explanation, 'common_mistake', q.common_mistake)
  from picked p
  join revision_questions q on q.id = p.id
  join revision_topics t on t.id = q.topic_id
  join subjects s on s.id = q.subject_id
  join revision_answer_keys k on k.question_id = q.id;

  select count(*), coalesce(sum(marks), 0) into v_n, v_total from revision_attempt_items where attempt_id = v_id;
  if v_n = 0 then raise exception 'revision:no_questions'; end if; -- undoes the empty test too
  update revision_attempts set question_count = v_n, total_marks = v_total,
    -- Fewer questions in the bank than asked for: the time shrinks to match.
    deadline_at = case when p_mode in ('timed', 'exam') and v_n < v_count
      then started_at + make_interval(mins => greatest(3, ceil(v_minutes::numeric * v_n / v_count)::int)) else deadline_at end
  where id = v_id;
  return v_id;
end;
$$;

-- ############################################################################
-- ## migrations/0040_revision_automatic_approval.sql
-- ############################################################################
-- Automatic approval of revision questions, beside the manual approval that is already there.
-- An administrator chooses between the two at any time. It starts on MANUAL, so running this changes nothing by itself.
--
-- Automatic never publishes on a guess. A question that is official, AI-written without a passed second check, a repeat
-- or a near repeat, one a person has already turned down, or one that fails the website's quality checks
-- (lib/revision/auto.ts) stays in the review list with the reasons. No question, approval, result or permission changes.

create table revision_settings (
  id boolean primary key default true check (id),
  approval_mode text not null default 'manual' check (approval_mode in ('manual', 'automatic')),
  changed_by uuid references profiles(id) on delete set null,
  changed_at timestamptz
);
insert into revision_settings default values;
alter table revision_settings enable row level security;
revoke all on revision_settings from public, anon, authenticated, service_role;
grant select, insert, update, delete on revision_settings to service_role;

-- What the automatic check decided: {"version", "at", "result": "approved" | "held", "reasons": [..]}.
-- It counts only for the version it looked at, so an edit needs a new check.
alter table revision_questions add column auto_check jsonb;
alter table revision_review_events drop constraint revision_review_events_action_check;
alter table revision_review_events add constraint revision_review_events_action_check
  check (action in ('created', 'edited', 'approve', 'reject', 'retire', 'reopen', 'auto_approve'));

-- Approved by the automatic check, and not decided by a person since.
create or replace function _revision_is_auto(q revision_questions) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select q.status = 'approved' and q.reviewed_by is null and coalesce(q.auto_check ->> 'result' = 'approved' and (q.auto_check ->> 'version')::int = q.version, false);
$$;

create or replace function revision_approval(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_manager(p_actor);
  return (select jsonb_build_object('mode', s.approval_mode, 'by', p.full_name, 'at', s.changed_at,
      'approved', (select count(*) from revision_questions q where _revision_is_auto(q)),
      'waiting', (select count(*) from revision_questions where status = 'in_review'))
    from revision_settings s left join profiles p on p.id = s.changed_by);
end;
$$;

create or replace function revision_set_approval(p_admin uuid, p_mode text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not revision_is_admin(p_admin) then raise exception 'revision:not_allowed'; end if;
  if coalesce(p_mode, '') not in ('manual', 'automatic') then raise exception 'revision:bad_question'; end if;
  update revision_settings set approval_mode = p_mode, changed_by = p_admin, changed_at = now() where approval_mode <> p_mode;
end;
$$;

-- The waiting questions to look at. p_ids: only these. Without it: everything not looked at yet, or with p_again also
-- those held before, longest ago first. Nothing in manual mode.
create or replace function revision_auto_queue(p_actor uuid, p_ids jsonb, p_again boolean) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _revision_require_manager(p_actor);
  if (select approval_mode from revision_settings) <> 'automatic' then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(_revision_question_json(x.id) order by x.n), '[]'::jsonb) from (
    select q.id, row_number() over (order by q.auto_check ->> 'at' nulls first, q.created_at, q.id) as n from revision_questions q
    where q.status = 'in_review'
      and (p_ids is null or q.id in (select value::uuid from jsonb_array_elements_text(p_ids)))
      and (p_ids is not null or p_again or q.auto_check is null or (q.auto_check ->> 'version')::int <> q.version)
    order by n limit 300) x);
end;
$$;

-- p_items: [{"id", "version", "reasons": [..]}], at most 100. The reasons are what the website's quality checks found.
-- The checks that need the whole bank are made here, one run at a time, so two copies can't both slip through.
create or replace function revision_auto_decide(p_actor uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_item jsonb; v_q revision_questions%rowtype; v_reasons text[]; v_similar jsonb; v_approved int := 0; v_held int := 0;
begin
  perform _revision_require_manager(p_actor);
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'revision:bad_question'; end if;
  perform pg_advisory_xact_lock(hashtext('revision_auto'));
  -- Held until the end: a switch back to manual waits for this run, and no run starts after it.
  perform 1 from revision_settings where approval_mode = 'automatic' for share;
  if not found then return jsonb_build_object('approved', 0, 'held', 0); end if;
  v_similar := revision_similar(p_actor, (select jsonb_agg(value -> 'id') from jsonb_array_elements(p_items)));

  for v_item in select value from jsonb_array_elements(p_items) loop
    select * into v_q from revision_questions where id = (v_item ->> 'id')::uuid for update;
    -- Edited or decided by a person in the meantime: leave it.
    if not found or v_q.status <> 'in_review' or v_q.version is distinct from (v_item ->> 'version')::int then continue; end if;
    if jsonb_typeof(v_item -> 'reasons') is distinct from 'array' then raise exception 'revision:bad_question'; end if;
    v_reasons := array(select jsonb_array_elements_text(v_item -> 'reasons'));

    if v_q.origin = 'official' then v_reasons := v_reasons || 'official'::text; end if;
    if v_q.origin = 'ai' and v_q.ai_check is null then v_reasons := v_reasons || 'not_checked'::text;
    elsif v_q.origin = 'ai' and (v_q.ai_check ->> 'ok') is distinct from 'true' then v_reasons := v_reasons || 'ai_doubt'::text; end if;
    if exists (select 1 from revision_review_events where question_id = v_q.id and action in ('reject', 'retire', 'reopen')) then
      v_reasons := v_reasons || 'person_decided'::text;
    end if;
    if exists (select 1 from revision_questions where content_hash = v_q.content_hash and id <> v_q.id) then
      v_reasons := v_reasons || 'duplicate'::text;
    elsif exists (select 1 from jsonb_array_elements(v_similar) x where x.value ->> 'for' = v_q.id::text) then
      v_reasons := v_reasons || 'similar'::text;
    end if;

    update revision_questions set auto_check = jsonb_build_object('version', version, 'at', now(),
        'result', case when cardinality(v_reasons) = 0 then 'approved' else 'held' end, 'reasons', to_jsonb(v_reasons)),
      status = case when cardinality(v_reasons) = 0 then 'approved' else status end,
      reviewed_at = case when cardinality(v_reasons) = 0 then now() else reviewed_at end
    where id = v_q.id;
    if cardinality(v_reasons) = 0 then
      insert into revision_review_events (question_id, question_version, actor_id, action, note)
      values (v_q.id, v_q.version, null, 'auto_approve', 'Passed the automatic quality and duplicate checks');
      v_approved := v_approved + 1;
    else
      v_held := v_held + 1;
    end if;
  end loop;
  return jsonb_build_object('approved', v_approved, 'held', v_held);
end;
$$;

-- As in 0038, plus "auto": why the automatic check left it waiting, or that it approved it.
create or replace function _revision_question_json(p_question uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', q.id, 'version', q.version, 'topic_id', q.topic_id, 'topic', t.name, 'subject_id', q.subject_id,
    'subject', s.name, 'grade_code', q.grade_code, 'kind', q.kind, 'difficulty', q.difficulty, 'prompt', q.prompt, 'figure', q.figure,
    'explanation', q.explanation, 'common_mistake', q.common_mistake, 'marks', q.marks, 'exam_style', q.exam_style, 'origin', q.origin,
    'source_note', q.source_note, 'status', q.status, 'ai_check', q.ai_check, 'review_note', q.review_note, 'reviewed_at', q.reviewed_at,
    'created_by', q.created_by,
    'auto', case when _revision_is_auto(q) then jsonb_build_object('result', 'approved', 'reasons', '[]'::jsonb)
                 when q.status = 'in_review' and (q.auto_check ->> 'version')::int = q.version then jsonb_build_object('result', q.auto_check -> 'result', 'reasons', q.auto_check -> 'reasons') end, 'accepted', to_jsonb(k.accepted), 'points', k.marking_points, 'model_answer', k.model_answer,
    'options', (select coalesce(jsonb_agg(jsonb_build_object('text', o.body, 'correct', o.is_correct) order by o.position), '[]'::jsonb)
                from revision_options o where o.question_id = q.id))
  from revision_questions q join revision_topics t on t.id = q.topic_id join subjects s on s.id = q.subject_id
  join revision_answer_keys k on k.question_id = q.id
  where q.id = p_question;
$$;

-- As in 0038, plus the status 'auto_approved': what the automatic check published, for a person to look over.
create or replace function revision_question_list(p_actor uuid, p_status text, p_grade text, p_subject uuid, p_topic uuid, p_origin text,
  p_search text, p_limit int, p_offset int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_like text := '%' || replace(replace(replace(btrim(p_search), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  perform _revision_require_manager(p_actor);
  return (
    with found as (
      select q.id, q.grade_code, q.subject_id, q.topic_id, q.created_at from revision_questions q
      where (p_status is null or q.status = p_status or (p_status = 'auto_approved' and _revision_is_auto(q))) and (p_grade is null or q.grade_code = p_grade)
        and (p_subject is null or q.subject_id = p_subject) and (p_topic is null or q.topic_id = p_topic)
        and (p_origin is null or q.origin = p_origin) and (coalesce(btrim(p_search), '') = '' or q.prompt ilike v_like)
    ), page as (select * from found order by grade_code, subject_id, topic_id, created_at, id limit least(p_limit, 500) offset greatest(p_offset, 0))
    select jsonb_build_object('total', (select count(*) from found),
      'items', (select coalesce(jsonb_agg(_revision_question_json(id) order by grade_code, subject_id, topic_id, created_at, id), '[]'::jsonb) from page)));
end;
$$;

-- As in 0038, plus the settings.
create or replace function delete_user_revision(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from revision_attempts where student_id = p_user;
  delete from revision_topic_progress where student_id = p_user;
  delete from revision_editors where teacher_id = p_user;
  delete from revision_assignments where student_id = p_user;
  update revision_assignments set assigned_by = null where assigned_by = p_user;
  update revision_questions set created_by = null where created_by = p_user;
  update revision_questions set reviewed_by = null where reviewed_by = p_user;
  update revision_review_events set actor_id = null where actor_id = p_user;
  update revision_assessments set created_by = null where created_by = p_user;
  update revision_attempt_items set marked_by = null where marked_by = p_user;
  update revision_settings set changed_by = null where changed_by = p_user;
  update revision_ai_jobs set requested_by = null where requested_by = p_user;
end;
$$;

revoke all on function _revision_is_auto(revision_questions) from public, anon, authenticated, service_role;
revoke all on function revision_approval(uuid), revision_set_approval(uuid, text), revision_auto_queue(uuid, jsonb, boolean), revision_auto_decide(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function revision_approval(uuid), revision_set_approval(uuid, text), revision_auto_queue(uuid, jsonb, boolean), revision_auto_decide(uuid, jsonb)
  to service_role;

-- ############################################################################
-- ## migrations/0041_automatic_coach_approval.sql
-- ############################################################################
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


-- ############################################################################
-- ## migrations/0042_hubs_and_communities.sql
-- ############################################################################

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
--   * No existing function is changed. Private messages stay between students and the coaches of their activities.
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
-- Works with or without 0037 (video qualities). Run the whole file at once: everything is between "begin" and "commit",
-- so if any part fails, nothing of it is kept.
--
-- Undo with supabase/rollback/0042_hubs_and_communities_rollback.sql.

begin;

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

-- Uploaded videos can have the same choice of qualities, where 0037 has been run. Without it they play as uploaded.
-- If 0037 is run AFTER this file, run this once, straight after it:
--   alter table video_streams drop constraint video_streams_bucket_check,
--     add constraint video_streams_bucket_check check (bucket in ('lesson-materials', 'activity-materials', 'hub-files'));
do $$ begin
  if to_regclass('public.video_streams') is not null then
    alter table public.video_streams
      drop constraint video_streams_bucket_check,
      add constraint video_streams_bucket_check check (bucket in ('lesson-materials', 'activity-materials', 'hub-files'));
  end if;
end $$;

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
        -- Where to send an item, only once it is paid for.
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

commit;

-- ############################################################################
-- ## migrations/0043_archive_activities.sql
-- ############################################################################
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

-- ############################################################################
-- ## migrations/0044_games_centre.sql
-- ############################################################################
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
