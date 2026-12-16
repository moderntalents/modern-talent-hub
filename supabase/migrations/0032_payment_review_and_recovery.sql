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
