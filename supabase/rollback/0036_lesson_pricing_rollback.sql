-- Undoes 0036_lesson_pricing.sql. Run by hand, only if needed, and only after the website is back on the earlier
-- release. It stops, changing nothing, if any lesson has a price or an enrolment, so no payment is ever lost.
-- The 'term' billing value stays: Postgres can't remove one, and nothing uses it.
begin;

do $$ begin
  if exists (select 1 from subscriptions where lesson_id is not null) or exists (select 1 from lessons where price > 0) then
    raise exception 'Some lessons have a price or enrolments, so this can''t be undone automatically.';
  end if;
end $$;

alter policy "lessons_read_published_or_own" on lessons
  using (status = 'published' or teacher_id = auth.uid() or is_admin());
drop function caller_has_paid_lesson(uuid);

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
alter function handle_transaction_completed() set search_path = public, pg_temp; -- as 0031 left it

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

alter table subscriptions
  drop constraint subscriptions_one_parent,
  drop column lesson_id,
  alter column activity_id set not null;
alter table lessons
  drop constraint lessons_price_valid,
  drop constraint lessons_free_means_no_price,
  drop constraint lessons_billing_offered,
  drop column price,
  drop column billing;

commit;
