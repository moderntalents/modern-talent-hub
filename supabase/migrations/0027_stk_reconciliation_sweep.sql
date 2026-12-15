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
