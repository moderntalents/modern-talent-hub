-- Modern Talent Hub — a priced activity can only be joined by paying for it.
-- Run after 0013_payment_state_machine_and_ledger.sql. Safe to run more than once. Changes no data.
--
-- The gap: while payments were switched off, the website enrolled students in priced activities for free, and
-- those enrolments stayed active after payments were switched back on. The website no longer does this; this
-- rule makes the database refuse it too, whichever website or key makes the request.
--
-- The rule, for activities priced above 0 (activities priced at 0 are unaffected, and so is the payments switch):
--   * an enrolment becomes 'active', or gets more time, only while its own payment is being completed;
--   * and, for every activity, an enrolment can't be moved to another student or activity.
--
-- How it knows a payment is being completed. handle_transaction_completed (0013) credits both wallets, then
-- activates the enrolment, and only then is the payment stored as 'completed'. So at that moment, and at no other:
--   * the ledger holds this payment's credits, for the full amount. Nobody else can write them: the browser and
--     the server key may only read the ledger, and payment_state_machine has already required a verified result
--     (M-Pesa result 0, how it was confirmed and, for a callback, the receipt and the exact amount); and
--   * the payment itself is not yet stored as 'completed'. Afterwards it is, so a payment works once: an old one
--     can't reactivate a cancelled enrolment.
-- Being inside some trigger, or a payment merely existing, proves nothing and is not looked at.
--
-- Existing enrolments, payments, ledger entries and wallets are not changed, and raising an activity's price later
-- does not affect the students already in it. Unlike the guards in 0004, 0012 and 0030, this applies to the service
-- role and the SQL Editor as well, because the website enrols students with the service role.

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

-- Only the trigger uses it.
revoke all on function public.guard_paid_enrolments() from public, anon, authenticated, service_role;

drop trigger if exists trg_guard_paid_enrolments on public.subscriptions;
create trigger trg_guard_paid_enrolments
  before insert or update on public.subscriptions
  for each row execute function public.guard_paid_enrolments();