// Route-level tests for the TEMPORARY single-payment debugging endpoint
// (app/api/cron/reconcile-test-payment/route.ts). Mirrors the style of
// tests/withdrawals-route.test.ts and tests/mpesa-callback-route.test.ts:
// calls the route's exported POST handler directly (no real Next.js server
// needed), and mocks out reconcilePendingPayment / createAdminClient so
// nothing here ever touches a real database or Daraja.
//
// The central property under test: this endpoint takes NO input of any kind
// for which payment to reconcile — the id is a hardcoded constant in the
// route itself. These tests prove that holds even when a request actively
// tries to supply a different id via the request body.

import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

const APPROVED_PAYMENT_ID = "02ddf69a-932a-4ad3-ae2f-219b0dbf2d21";
const REAL_SECRET = "test-only-cron-secret-value";

let originalSecret: string | undefined;
beforeEach(() => {
  originalSecret = process.env.CRON_SECRET;
  process.env.CRON_SECRET = REAL_SECRET;
});
afterEach(() => {
  if (originalSecret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = originalSecret;
});

function request(opts: { secret?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.secret !== undefined) headers.authorization = `Bearer ${opts.secret}`;
  return new Request("https://example.invalid/api/cron/reconcile-test-payment", {
    method: "POST",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

describe("temporary single-payment reconciliation endpoint: auth gate", () => {
  test("a missing Authorization header is rejected with 401 (fails closed)", async () => {
    const { POST } = await import("@/app/api/cron/reconcile-test-payment/route");
    const res = await POST(request());
    assert.equal(res.status, 401);
  });

  test("the wrong bearer token is rejected with 401", async () => {
    const { POST } = await import("@/app/api/cron/reconcile-test-payment/route");
    const res = await POST(request({ secret: "guessed-wrong" }));
    assert.equal(res.status, 401);
  });

  test("no CRON_SECRET configured at all also rejects (fails closed, not open)", async () => {
    delete process.env.CRON_SECRET;
    const { POST } = await import("@/app/api/cron/reconcile-test-payment/route");
    const res = await POST(request({ secret: "anything" }));
    assert.equal(res.status, 401);
  });
});

describe("temporary single-payment reconciliation endpoint: cannot process any other payment", () => {
  test("reconcilePendingPayment is never called at all when unauthorized", async (t) => {
    const calls: string[] = [];
    t.mock.module("@/lib/mpesa-payments", {
      namedExports: {
        reconcilePendingPayment: async (_admin: unknown, transactionId: string) => {
          calls.push(transactionId);
          return { outcome: "still_pending", status: "pending" };
        },
      },
    });
    t.mock.module("@/lib/supabase/admin", {
      namedExports: { createAdminClient: () => ({}) },
    });

    const { POST } = await import("@/app/api/cron/reconcile-test-payment/route");
    const res = await POST(request({ secret: "wrong", body: { transactionId: "some-other-payment-id" } }));

    assert.equal(res.status, 401);
    assert.deepEqual(calls, []);
  });

  test("when authorized, reconcilePendingPayment is called with ONLY the hardcoded approved id — an attacker-supplied id in the body is ignored", async (t) => {
    const calls: string[] = [];
    t.mock.module("@/lib/mpesa-payments", {
      namedExports: {
        reconcilePendingPayment: async (_admin: unknown, transactionId: string) => {
          calls.push(transactionId);
          return { outcome: "still_pending", status: "pending" };
        },
      },
    });
    t.mock.module("@/lib/supabase/admin", {
      namedExports: { createAdminClient: () => ({}) },
    });

    const { POST } = await import("@/app/api/cron/reconcile-test-payment/route");
    const res = await POST(
      request({ secret: REAL_SECRET, body: { transactionId: "some-other-payment-id", id: "yet-another-id" } }),
    );

    assert.equal(res.status, 200);
    assert.deepEqual(calls, [APPROVED_PAYMENT_ID]);
    assert.ok(!calls.includes("some-other-payment-id"));
    assert.ok(!calls.includes("yet-another-id"));
  });

  test("when authorized with no body at all, still reconciles exactly the hardcoded approved id", async (t) => {
    const calls: string[] = [];
    t.mock.module("@/lib/mpesa-payments", {
      namedExports: {
        reconcilePendingPayment: async (_admin: unknown, transactionId: string) => {
          calls.push(transactionId);
          return { outcome: "still_pending", status: "pending" };
        },
      },
    });
    t.mock.module("@/lib/supabase/admin", {
      namedExports: { createAdminClient: () => ({}) },
    });

    const { POST } = await import("@/app/api/cron/reconcile-test-payment/route");
    const res = await POST(request({ secret: REAL_SECRET }));

    assert.equal(res.status, 200);
    assert.deepEqual(calls, [APPROVED_PAYMENT_ID]);
  });
});
