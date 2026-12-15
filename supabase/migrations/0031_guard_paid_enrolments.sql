-- Modern Talent Hub — a priced activity can only be joined by paying for it.
-- Run after 0013_payment_state_machine_and_ledger.sql. Safe to run more than once. Changes no data.
--
-- The gap: while payments were switched off, the website enrolled students in priced activities for free, and
-- those enrolments stayed active after payments were switched back on. The website no longer does this; this
-- rule makes the database refuse it too, whichever website or key makes the request.
--
-- The rule: an enrolment in an activity priced above 0 becomes 'active' only as part of its own payment being
-- completed (handle_transaction_completed, the trigger on payment_transactions). Activities priced at 0 are
-- unaffected. The payments switch makes no difference here.
--
-- It looks only at enrolments BECOMING active. Existing active enrolments, payments, ledger entries and wallets
-- are not read or changed, and raising an activity's price later does not affect the students already in it.
-- Unlike the guards in 0004, 0012 and 0030, it applies to the service role and the SQL Editor as well, because
-- the website enrols students with the service role.

create or replace function guard_paid_enrolments()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from 'active' then
    return new;
  end if;

  if tg_op = 'UPDATE'
     and old.status = 'active'
     and new.activity_id = old.activity_id
     and new.student_id = old.student_id then
    return new;
  end if;

  if not exists (select 1 from activities a where a.id = new.activity_id and a.price > 0) then
    return new;
  end if;

  -- Depth 1 is a direct write. Completing a payment updates the enrolment from inside its own trigger, so it
  -- arrives here at depth 2 or more.
  if pg_trigger_depth() > 1
     and exists (select 1 from payment_transactions p where p.subscription_id = new.id) then
    return new;
  end if;

  raise exception 'This activity must be paid for before joining.';
end;
$$;

-- Only the trigger uses it.
revoke all on function guard_paid_enrolments() from public, anon, authenticated;

drop trigger if exists trg_guard_paid_enrolments on subscriptions;
create trigger trg_guard_paid_enrolments
  before insert or update on subscriptions
  for each row execute function guard_paid_enrolments();