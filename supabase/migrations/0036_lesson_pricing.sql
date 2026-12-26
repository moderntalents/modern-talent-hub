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
