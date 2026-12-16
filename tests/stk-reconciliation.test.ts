// Stage 2 tests for the STK reconciliation claim/lease mechanism added in
// 0027_stk_reconciliation_sweep.sql: claim_payment_for_reconciliation() /
// release_payment_reconciliation_claim(), as used from inside
// reconcilePendingPayment() (lib/mpesa-payments.ts) and from the new sweep
// (sweepStalePendingStkPayments). Runs against a REAL PGlite database with
// the actual migrations applied, exactly like mpesa-callback-integration.test.ts
// — the claim/release RPC calls here execute the real SQL functions, not a
// JS approximation of them.
//
// This file is additive: it does not modify mpesa-callback-integration.test.ts
// or mpesa-callback-route-audit.test.ts (the existing 18 Stage 1 tests).

import { test, describe, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb } from "./helpers/db";
import { seedWorld } from "./helpers/seed";
import { fakeAdmin } from "./helpers/fake-admin";
import { newPayment, resetPayments } from "./helpers/payments";
import { reconcilePendingPayment, sweepStalePendingStkPayments } from "@/lib/mpesa-payments";
import type { StkQueryResult } from "@/lib/mpesa";

let db: PGlite;
let admin: ReturnType<typeof fakeAdmin>;

before(async () => {
  db = await createTestDb();
  await seedWorld(db);
  admin = fakeAdmin(db);
});
beforeEach(async () => {
  await resetPayments(db);
});

function stubQuery(result: StkQueryResult) {
  return async () => result;
}

async function row(id: string) {
  const r = await db.query<Record<string, unknown>>("select * from payment_transactions where id = $1", [id]);
  return r.rows[0];
}

/**
 * Backdates a payment's created_at so the sweep's staleness filter picks it
 * up. created_at is one of the columns the 0013 payment_state_machine()
 * trigger treats as immutable ("A payment's amount and parties cannot be
 * changed after it is created") — by design, for real application code.
 * This test-only helper briefly disables triggers the same way
 * tests/helpers/payments.ts's resetPayments() already does between tests, to
 * simulate a payment that was simply created earlier, not to exercise (or
 * bypass) that immutability guarantee itself.
 */
async function backdate(id: string, minutesAgo: number) {
  await db.exec("set session_replication_role = replica;");
  await db.query("update payment_transactions set created_at = now() - make_interval(mins => $2) where id = $1", [id, minutesAgo]);
  await db.exec("set session_replication_role = default;");
}

/**
 * Wraps `fakeAdmin()` so a specific RPC function name resolves to a forced
 * result instead of running the real SQL — used to simulate a claim or
 * release RPC failure deterministically, the same technique
 * mpesa-callback-integration.test.ts uses for forced UPDATE failures.
 */
function withRpcOverride(
  real: ReturnType<typeof fakeAdmin>,
  overrides: Record<string, () => Promise<{ data: unknown; error: { message: string } | null }>>,
): ReturnType<typeof fakeAdmin> {
  return {
    from: (table: string) => (real as unknown as { from: (t: string) => unknown }).from(table),
    rpc: (fn: string, args?: Record<string, unknown>) => {
      if (overrides[fn]) return overrides[fn]();
      return (real as unknown as { rpc: (f: string, a?: Record<string, unknown>) => unknown }).rpc(fn, args);
    },
  } as unknown as ReturnType<typeof fakeAdmin>;
}

describe("reconciliation claim — concurrency", () => {
  test("two concurrent sweep runs cannot both claim and reconcile the same stale STK payment", async () => {
    const p = await newPayment(db, { amount: 1000, checkout: "co-sweep-concurrent-1" });
    await backdate(p.id, 60);

    const [results1, results2] = await Promise.all([
      sweepStalePendingStkPayments(admin, { staleMinutes: 30, leaseMinutes: 10 }),
      sweepStalePendingStkPayments(admin, { staleMinutes: 30, leaseMinutes: 10 }),
    ]);

    const mine = [...results1, ...results2].filter((r) => r.paymentId === p.id);
    assert.equal(mine.length, 2, "both sweep runs should have seen this payment as a candidate");

    const claimedCount = mine.filter((r) => r.outcome === "already_claimed").length;
    const proceededCount = mine.filter((r) => r.outcome !== "already_claimed").length;
    assert.equal(claimedCount, 1, "exactly one run should have been told the claim was already held");
    assert.equal(proceededCount, 1, "exactly one run should have actually proceeded past the claim");

    const r = await row(p.id);
    // Only the one run that actually proceeded calls bumpQueryAttempt.
    assert.equal(r.query_attempts, 1, "only the winning run should have recorded a query attempt");
  });

  test("a sweep run and a concurrent on-demand reconciliation cannot both act on the same payment", async () => {
    const p = await newPayment(db, { amount: 1000, checkout: "co-sweep-concurrent-2" });
    await backdate(p.id, 60);

    const [sweepResults, onDemandResult] = await Promise.all([
      sweepStalePendingStkPayments(admin, { staleMinutes: 30, leaseMinutes: 10 }),
      reconcilePendingPayment(
        admin,
        p.id,
        stubQuery({ checkoutRequestId: "co-sweep-concurrent-2", resultCode: 0, resultDesc: "ok", merchantRequestId: "mr-1" }),
      ),
    ]);

    const sweepOutcome = sweepResults.find((r) => r.paymentId === p.id)?.outcome;
    assert.ok(sweepOutcome, "the sweep should have seen this payment as a candidate");

    const bothOutcomes = [sweepOutcome, onDemandResult.outcome];
    const claimedCount = bothOutcomes.filter((o) => o === "already_claimed").length;
    assert.equal(claimedCount, 1, "exactly one of the sweep and the on-demand call should have been told the claim was already held");
  });
});

describe("reconciliation claim — fail-closed on claim RPC error", () => {
  test("a claim RPC failure prevents Daraja from being called and leaves the payment untouched", async () => {
    const p = await newPayment(db, { amount: 1000, checkout: "co-claim-fail-1" });
    const wrapped = withRpcOverride(admin, {
      claim_payment_for_reconciliation: async () => ({ data: null, error: { message: "simulated claim RPC failure" } }),
    });
    const mustNotBeCalled = async (): Promise<StkQueryResult> => {
      throw new Error("must not be called when the claim RPC fails");
    };

    const result = await reconcilePendingPayment(wrapped, p.id, mustNotBeCalled);

    assert.equal(result.outcome, "claim_failed");
    const r = await row(p.id);
    assert.equal(r.status, "pending");
    assert.equal(r.query_attempts, 0, "no query attempt should have been recorded — Daraja was never called");
  });
});

describe("reconciliation claim — release behaviour", () => {
  test("a successful reconciliation releases its claim promptly, before the lease would otherwise expire", async () => {
    const p = await newPayment(db, { amount: 1000, checkout: "co-release-1" });

    // "still processing" leaves the payment pending, but the claim taken for
    // this attempt must still be released at the end — a later legitimate
    // check must not be blocked for the rest of the 10-minute lease.
    const first = await reconcilePendingPayment(
      admin,
      p.id,
      stubQuery({ checkoutRequestId: "co-release-1", resultCode: null, resultDesc: "still processing" }),
      10,
    );
    assert.equal(first.outcome, "still_pending");

    const afterFirst = await row(p.id);
    assert.equal(afterFirst.reconciliation_claimed_at, null, "the claim should have been released, not left held for the lease window");
    assert.equal(afterFirst.reconciliation_claim_token, null);

    // Immediately reconciling again must succeed (fresh claim), not come
    // back "already_claimed" — proving the first call's release actually
    // freed the row rather than leaving it locked. (Safaricom is asked at most every 10 seconds, so time passes first.)
    await db.query("update payment_transactions set last_queried_at = now() - interval '11 seconds' where id = $1", [p.id]);
    const second = await reconcilePendingPayment(
      admin,
      p.id,
      stubQuery({ checkoutRequestId: "co-release-1", resultCode: 0, resultDesc: "ok", merchantRequestId: "mr-2" }),
      10,
    );
    assert.equal(second.outcome, "completed");
  });

  test("a claim is also released when the Daraja query itself throws (query_unavailable path)", async () => {
    const p = await newPayment(db, { amount: 1000, checkout: "co-release-2" });
    const failingQuery = async (): Promise<StkQueryResult> => {
      throw new Error("M-Pesa STK status query timed out.");
    };

    const result = await reconcilePendingPayment(admin, p.id, failingQuery, 10);
    assert.equal(result.outcome, "query_unavailable");

    const r = await row(p.id);
    assert.equal(r.reconciliation_claimed_at, null, "the claim should be released even when the Daraja call itself throws");
    assert.equal(r.reconciliation_claim_token, null);
  });

  test("a release RPC failure is logged but does not change the returned outcome or the completed payment", async () => {
    const p = await newPayment(db, { amount: 1000, checkout: "co-release-fail-1" });
    const wrapped = withRpcOverride(admin, {
      release_payment_reconciliation_claim: async () => ({ data: null, error: { message: "simulated release RPC failure" } }),
    });

    const result = await reconcilePendingPayment(
      wrapped,
      p.id,
      stubQuery({ checkoutRequestId: "co-release-fail-1", resultCode: 0, resultDesc: "ok", merchantRequestId: "mr-3" }),
    );

    // The release failing must never mask the real reconciliation result:
    // the payment really was completed and credited before release was even
    // attempted.
    assert.equal(result.outcome, "completed");
    const r = await row(p.id);
    assert.equal(r.status, "completed");
  });
});

describe("reconciliation claim — lease expiry and crash recovery", () => {
  test("an expired lease can be re-claimed even though the original holder never released it (simulated crash)", async () => {
    const p = await newPayment(db, { amount: 1000, checkout: "co-crash-1" });

    const { data: firstToken, error: firstError } = await admin.rpc("claim_payment_for_reconciliation", {
      p_payment_id: p.id,
      p_lease_minutes: 10,
    });
    assert.equal(firstError, null);
    assert.ok(firstToken, "the first claim should have succeeded");

    // Simulate the holder crashing before it ever reaches the `finally`
    // release: back-date the claim past its lease window directly, without
    // calling release_payment_reconciliation_claim at all.
    await db.query("update payment_transactions set reconciliation_claimed_at = now() - interval '20 minutes' where id = $1", [p.id]);

    const { data: secondToken, error: secondError } = await admin.rpc("claim_payment_for_reconciliation", {
      p_payment_id: p.id,
      p_lease_minutes: 10,
    });
    assert.equal(secondError, null);
    assert.ok(secondToken, "the expired lease should be re-claimable");
    assert.notEqual(secondToken, firstToken, "the recovered claim should get a fresh token");

    // And a live (unexpired) claim must NOT be takeable — proves the
    // recovery above is specifically about expiry, not a missing guard.
    const { data: thirdToken } = await admin.rpc("claim_payment_for_reconciliation", {
      p_payment_id: p.id,
      p_lease_minutes: 10,
    });
    assert.equal(thirdToken, null, "a live claim must not be re-claimable");
  });

  test("release only clears the exact claim it was given — a stale token can never release a newer, live claim", async () => {
    const p = await newPayment(db, { amount: 1000, checkout: "co-crash-2" });

    const { data: staleToken } = await admin.rpc("claim_payment_for_reconciliation", { p_payment_id: p.id, p_lease_minutes: 10 });
    assert.ok(staleToken);

    // Expire it and let a second process re-claim it.
    await db.query("update payment_transactions set reconciliation_claimed_at = now() - interval '20 minutes' where id = $1", [p.id]);
    const { data: freshToken } = await admin.rpc("claim_payment_for_reconciliation", { p_payment_id: p.id, p_lease_minutes: 10 });
    assert.ok(freshToken);

    // The original (now-stale) token must not be able to release the newer claim.
    const { data: releasedByStale } = await admin.rpc("release_payment_reconciliation_claim", {
      p_payment_id: p.id,
      p_claim_token: staleToken,
    });
    assert.equal(releasedByStale, false, "a stale token must not release a different, live claim");

    const r = await row(p.id);
    assert.equal(r.reconciliation_claim_token, freshToken, "the live claim must still be the fresh one, untouched");

    // The actual current holder's token releases it correctly.
    const { data: releasedByFresh } = await admin.rpc("release_payment_reconciliation_claim", {
      p_payment_id: p.id,
      p_claim_token: freshToken,
    });
    assert.equal(releasedByFresh, true);
  });

  test("claim_payment_for_reconciliation rejects a zero, negative, or missing lease", async () => {
    const p = await newPayment(db, { amount: 1000, checkout: "co-lease-validation-1" });

    for (const bad of [0, -5, null] as (number | null)[]) {
      const { data, error } = await admin.rpc("claim_payment_for_reconciliation", {
        p_payment_id: p.id,
        p_lease_minutes: bad as number,
      });
      assert.equal(data, null);
      assert.ok(error, `p_lease_minutes=${bad} should be rejected`);
    }
  });
});

describe("sweepStalePendingStkPayments — candidate selection", () => {
  test("only payments older than staleMinutes are swept; fresh pending payments are left alone", async () => {
    const stale = await newPayment(db, { amount: 1000, checkout: "co-stale-1" });
    const fresh = await newPayment(db, { amount: 1000, checkout: "co-fresh-1" });
    await backdate(stale.id, 60);
    // `fresh` keeps its just-created created_at.

    const results = await sweepStalePendingStkPayments(admin, { staleMinutes: 30, leaseMinutes: 10 });

    const ids = results.map((r) => r.paymentId);
    assert.ok(ids.includes(stale.id), "the stale payment should have been a candidate");
    assert.ok(!ids.includes(fresh.id), "the fresh payment should not have been touched");
  });
});
