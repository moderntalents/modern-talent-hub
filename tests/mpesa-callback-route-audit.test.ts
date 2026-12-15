// Route-level tests for the STK callback's outer exception-auditing path, added
// alongside the existing lib/mpesa-payments.ts integration suite
// (mpesa-callback-integration.test.ts), which already covers applyStkCallback's
// own internal behaviour in depth and is left untouched by this file.
//
// These tests exercise the ACTUAL route handler
// (app/api/mpesa/callback/[secret]/route.ts) end to end, with two of its
// dependencies swapped out via Node's experimental module-mocking support:
//   - "@/lib/mpesa-payments": applyStkCallback is replaced with a function that
//     always throws (simulating the one case the route's outer catch exists
//     for); logCallback and parseStkCallback are passed through UNCHANGED —
//     these tests verify the real audit-writing function, not a re-implementation
//     of it.
//   - "@/lib/supabase/admin": createAdminClient is replaced with an adapter over
//     a real, disposable PGlite database (the same fakeAdmin() used by the
//     existing suite), so the audit row these tests check for is a real
//     database write, not an assertion about a mock's call arguments.
//
// Run with the extra `--experimental-test-module-mocks` flag, e.g.:
//   node --conditions=react-server --import tsx --experimental-test-module-mocks \
//     --test tests/mpesa-callback-route-audit.test.ts
// (The project's own `npm test` script is unchanged by this file.)

import { test, describe, before, after, mock } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb } from "./helpers/db";
import { fakeAdmin } from "./helpers/fake-admin";

const TEST_SECRET = "route-audit-test-secret";

function stkPayload(checkoutRequestId: string) {
  return {
    Body: {
      stkCallback: {
        MerchantRequestID: "mr-" + checkoutRequestId,
        CheckoutRequestID: checkoutRequestId,
        ResultCode: 0,
        ResultDesc: "The service request is processed successfully.",
        CallbackMetadata: {
          Item: [
            { Name: "Amount", Value: 1000 },
            { Name: "MpesaReceiptNumber", Value: "RCPT" + checkoutRequestId.toUpperCase() },
            { Name: "TransactionDate", Value: 20240115103000 },
            { Name: "PhoneNumber", Value: "254712345678" },
          ],
        },
      },
    },
  };
}

function callbackRequest(payload: unknown) {
  return new Request(`https://staging.test/api/mpesa/callback/${TEST_SECRET}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function callbackLogRows(db: PGlite, checkoutRequestId: string) {
  const r = await db.query<Record<string, unknown>>(
    "select outcome, outcome_detail, merchant_request_id, result_code from mpesa_callbacks where checkout_request_id = $1 order by id",
    [checkoutRequestId],
  );
  return r.rows;
}

// Forces every `.insert()` call against `table` to resolve as a database error
// instead of touching the real database — mirrors the existing
// withForcedUpdateError helper in mpesa-callback-integration.test.ts, but for
// inserts, so logCallback's own insert can be made to fail deterministically.
function withForcedInsertError(db: PGlite, table: string) {
  const real = fakeAdmin(db) as unknown as { from: (t: string) => Record<string, unknown> };
  return {
    from: (t: string) => {
      const builder = real.from(t) as { insert: (p: unknown) => unknown };
      if (t !== table) return builder;
      builder.insert = (payload: unknown) => ({
        select: () => ({
          single: () => Promise.resolve({ data: null, error: { message: "simulated insert failure" } }),
        }),
        then: (resolve: (r: unknown) => unknown) => resolve({ data: null, error: { message: "simulated insert failure" } }),
      });
      return builder;
    },
  } as unknown as ReturnType<typeof fakeAdmin>;
}

let db: PGlite;
let realLogCallback: typeof import("@/lib/mpesa-payments").logCallback;
let realParseStkCallback: typeof import("@/lib/mpesa-payments").parseStkCallback;

// TypeScript can only statically resolve a dynamic import() given a literal
// specifier; the query string below is a runtime-only cache-busting trick (so
// each test gets a fresh module instance that picks up that test's own
// mock.module() calls) and isn't a real path, so it's routed through a
// variable here and cast to the real module's type instead.
type CallbackRouteModule = typeof import("@/app/api/mpesa/callback/[secret]/route");
async function importRouteFresh(cacheKey: string): Promise<CallbackRouteModule> {
  const specifier = "@/app/api/mpesa/callback/[secret]/route?case=" + cacheKey;
  return (await import(specifier)) as CallbackRouteModule;
}

before(async () => {
  process.env.MPESA_CALLBACK_SECRET = TEST_SECRET;
  db = await createTestDb();
  const real = await import("@/lib/mpesa-payments");
  realLogCallback = real.logCallback;
  realParseStkCallback = real.parseStkCallback;
});

after(async () => {
  delete process.env.MPESA_CALLBACK_SECRET;
});

describe("STK callback route — unhandled-exception audit path", () => {
  test("an unexpected exception from applyStkCallback writes a 'rejected' audit row with the correct details", async () => {
    const throwingApply = mock.module("@/lib/mpesa-payments", {
      namedExports: {
        applyStkCallback: async () => {
          throw new Error("simulated unexpected failure");
        },
        logCallback: realLogCallback,
        parseStkCallback: realParseStkCallback,
      },
    });
    const adminMock = mock.module("@/lib/supabase/admin", {
      namedExports: { createAdminClient: () => fakeAdmin(db) },
    });

    try {
      const { POST } = await importRouteFresh("audit-success");
      const payload = stkPayload("co-route-audit-1");

      const res = await POST(callbackRequest(payload), { params: Promise.resolve({ secret: TEST_SECRET }) });

      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { ResultCode: 0, ResultDesc: "Accepted" });

      const rows = await callbackLogRows(db, "co-route-audit-1");
      assert.equal(rows.length, 1, "exactly one audit row for this otherwise-untracked failure");
      assert.equal(rows[0].outcome, "rejected");
      assert.equal(rows[0].outcome_detail, "unhandled exception in callback route");
      assert.equal(rows[0].merchant_request_id, "mr-co-route-audit-1");
      assert.equal(rows[0].result_code, 0);
    } finally {
      throwingApply.restore();
      adminMock.restore();
    }
  });

  test("a failure while writing the audit row does not interrupt the callback response", async () => {
    const throwingApply = mock.module("@/lib/mpesa-payments", {
      namedExports: {
        applyStkCallback: async () => {
          throw new Error("simulated unexpected failure");
        },
        logCallback: realLogCallback,
        parseStkCallback: realParseStkCallback,
      },
    });
    const faultyAdminMock = mock.module("@/lib/supabase/admin", {
      namedExports: { createAdminClient: () => withForcedInsertError(db, "mpesa_callbacks") },
    });

    try {
      const { POST } = await importRouteFresh("audit-write-fails");
      const payload = stkPayload("co-route-audit-2");

      const res = await POST(callbackRequest(payload), { params: Promise.resolve({ secret: TEST_SECRET }) });

      assert.equal(res.status, 200, "the route must not throw or return an error status just because the audit write failed");
      assert.deepEqual(await res.json(), { ResultCode: 0, ResultDesc: "Accepted" });

      const rows = await callbackLogRows(db, "co-route-audit-2");
      assert.equal(rows.length, 0, "the forced insert failure means no row was actually written — confirms the failure really happened, not that it silently succeeded");
    } finally {
      throwingApply.restore();
      faultyAdminMock.restore();
    }
  });

  test("Daraja receives the unchanged 200 Accepted response on the ordinary (non-exception) path too", async () => {
    // No mocking of applyStkCallback here — this uses the REAL lib/mpesa-payments
    // module (dynamic import without any active mock), against a checkoutRequestId
    // that matches no payment, exercising the existing "unmatched" outcome to
    // confirm the response shape is identical whether or not the new catch-block
    // code runs at all.
    const adminMock = mock.module("@/lib/supabase/admin", {
      namedExports: { createAdminClient: () => fakeAdmin(db) },
    });
    try {
      const { POST } = await importRouteFresh("ordinary-path");
      const payload = stkPayload("co-route-audit-3-unmatched");

      const res = await POST(callbackRequest(payload), { params: Promise.resolve({ secret: TEST_SECRET }) });

      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { ResultCode: 0, ResultDesc: "Accepted" });

      const rows = await callbackLogRows(db, "co-route-audit-3-unmatched");
      assert.deepEqual(
        rows.map((r) => r.outcome),
        ["received", "unmatched"],
        "the ordinary path's own outcomes are unaffected by the new catch-block code",
      );
    } finally {
      adminMock.restore();
    }
  });
});
