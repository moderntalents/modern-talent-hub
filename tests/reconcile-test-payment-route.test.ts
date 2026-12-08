// Route-level tests for the TEMPORARY single-payment debugging endpoint
// (app/api/cron/reconcile-test-payment/route.ts). Mirrors the style of
// tests/withdrawals-route.test.ts and tests/mpesa-callback-route-audit.test.ts:
// calls the route's exported POST handler directly (no real Next.js server
// needed), and mocks out reconcilePendingPayment / createAdminClient so
// nothing here ever touches a real database or Daraja.
//
// The central property under test: this endpoint takes NO input of any kind
// for which payment to reconcile — the id is a hardcoded constant in the
// route itself. These tests prove that holds even when a request actively
// tries to supply a different id via the request body.
//
// Run with the extra `--experimental-test-module-mocks` flag (already in the
// project's own `npm test` script), e.g.:
//   node --conditions=react-server --import tsx --experimental-test-module-mocks \
//     --test tests/reconcile-test-payment-route.test.ts

import { test, describe, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";

const APPROVED_PAYMENT_ID = "02ddf69a-932a-4ad3-ae2f-219b0dbf2d21";
const REAL_SECRET = "test-only-cron-secret-value";

// TypeScript can only statically resolve a dynamic import() given a literal
// specifier; the query string below is a runtime-only cache-busting trick (so
// each test gets a fresh module instance that picks up that test's own
// mock.module() calls) and isn't a real path, so it's routed through a
// variable here and cast to the real module's type instead — same technique
// as tests/mpesa-callback-route-audit.test.ts.
type ReconcileTestPaymentRouteModule = typeof import("@/app/api/cron/reconcile-test-payment/route");
let caseCounter = 0;
async function importRouteFresh(): Promise<ReconcileTestPaymentRouteModule> {
  const specifier = "@/app/api/cron/reconcile-test-payment/route?case=" + ++caseCounter;
  return (await import(specifier)) as ReconcileTestPaymentRouteModule;
}

let originalSecret: string | undefined;
beforeEach(() => {
  originalSecret = process.env.CRON_SECRET;
  process.env.CRON_SECRET = REAL_SECRET;
});
afterEach(() => {
  if (originalSecret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = originalSecret;
  mock.reset();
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
    const { POST } = await importRouteFresh();
    const res = await POST(request());
    assert.equal(res.status, 401);
  });

  test("the wrong bearer token is rejected with 401", async () => {
    const { POST } = await importRouteFresh();
    const res = await POST(request({ secret: "guessed-wrong" }));
    assert.equal(res.status, 401);
  });

  test("no CRON_SECRET configured at all also rejects (fails closed, not open)", async () => {
    delete process.env.CRON_SECRET;
    const { POST } = await importRouteFresh();
    const res = await POST(request({ secret: "anything" }));
    assert.equal(res.status, 401);
  });
});

describe("temporary single-payment reconciliation endpoint: cannot process any other payment", () => {
  test("reconcilePendingPayment is never called at all when unauthorized", async () => {
    const calls: string[] = [];
    mock.module("@/lib/mpesa-payments", {
      namedExports: {
        reconcilePendingPayment: async (_admin: unknown, transactionId: string) => {
          calls.push(transactionId);
          return { outcome: "still_pending", status: "pending" };
        },
      },
    });
    mock.module("@/lib/supabase/admin", {
      namedExports: { createAdminClient: () => ({}) },
    });

    const { POST } = await importRouteFresh();
    const res = await POST(request({ secret: "wrong", body: { transactionId: "some-other-payment-id" } }));

    assert.equal(res.status, 401);
    assert.deepEqual(calls, []);
  });

  test("when authorized, reconcilePendingPayment is called with ONLY the hardcoded approved id — an attacker-supplied id in the body is ignored", async () => {
    const calls: string[] = [];
    mock.module("@/lib/mpesa-payments", {
      namedExports: {
        reconcilePendingPayment: async (_admin: unknown, transactionId: string) => {
          calls.push(transactionId);
          return { outcome: "still_pending", status: "pending" };
        },
      },
    });
    mock.module("@/lib/supabase/admin", {
      namedExports: { createAdminClient: () => ({}) },
    });

    const { POST } = await importRouteFresh();
    const res = await POST(
      request({ secret: REAL_SECRET, body: { transactionId: "some-other-payment-id", id: "yet-another-id" } }),
    );

    assert.equal(res.status, 200);
    assert.deepEqual(calls, [APPROVED_PAYMENT_ID]);
    assert.ok(!calls.includes("some-other-payment-id"));
    assert.ok(!calls.includes("yet-another-id"));
  });

  test("when authorized with no body at all, still reconciles exactly the hardcoded approved id", async () => {
    const calls: string[] = [];
    mock.module("@/lib/mpesa-payments", {
      namedExports: {
        reconcilePendingPayment: async (_admin: unknown, transactionId: string) => {
          calls.push(transactionId);
          return { outcome: "still_pending", status: "pending" };
        },
      },
    });
    mock.module("@/lib/supabase/admin", {
      namedExports: { createAdminClient: () => ({}) },
    });

    const { POST } = await importRouteFresh();
    const res = await POST(request({ secret: REAL_SECRET }));

    assert.equal(res.status, 200);
    assert.deepEqual(calls, [APPROVED_PAYMENT_ID]);
  });
});
