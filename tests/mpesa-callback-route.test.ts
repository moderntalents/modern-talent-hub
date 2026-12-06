// Tests the route-level concerns of app/api/mpesa/callback/[secret]/route.ts that live
// outside lib/mpesa-payments.ts: the callback secret gate, and rejecting an unparseable
// payload before anything ever reaches the database. Calls the route's exported POST
// handler directly (a plain async function) — no real Next.js server needed.

import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { POST } from "@/app/api/mpesa/callback/[secret]/route";

const REAL_SECRET = "correct-horse-battery-staple";
const STAGING_SECRET = "staging-only-pass-phrase";

let originalSecret: string | undefined;
let originalStagingSecret: string | undefined;
let originalVercelEnv: string | undefined;
beforeEach(() => {
  originalSecret = process.env.MPESA_CALLBACK_SECRET;
  originalStagingSecret = process.env.MPESA_CALLBACK_SECRET_STAGING;
  originalVercelEnv = process.env.VERCEL_ENV;
  process.env.MPESA_CALLBACK_SECRET = REAL_SECRET;
  delete process.env.MPESA_CALLBACK_SECRET_STAGING;
  delete process.env.VERCEL_ENV;
});
afterEach(() => {
  if (originalSecret === undefined) delete process.env.MPESA_CALLBACK_SECRET;
  else process.env.MPESA_CALLBACK_SECRET = originalSecret;

  if (originalStagingSecret === undefined) delete process.env.MPESA_CALLBACK_SECRET_STAGING;
  else process.env.MPESA_CALLBACK_SECRET_STAGING = originalStagingSecret;

  if (originalVercelEnv === undefined) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = originalVercelEnv;
});

function request(body: unknown) {
  return new Request("https://example.invalid/api/mpesa/callback/x", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

// On preview (Staging), the secret travels as a header — the path segment is
// a fixed, non-secret placeholder (what the Cloudflare relay forwards as),
// never checked for auth on preview. `headerSecret` of `undefined` omits the
// header entirely, simulating a request that never reached the relay.
function previewRequest(body: unknown, headerSecret?: string) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (headerSecret !== undefined) headers["x-mpesa-callback-secret"] = headerSecret;
  return new Request("https://example.invalid/api/mpesa/callback/via-relay", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

describe("callback secret gate", () => {
  test("the wrong secret is rejected with a generic 404 before touching anything", async () => {
    const res = await POST(request({ Body: { stkCallback: {} } }), { params: Promise.resolve({ secret: "guessed-wrong" }) });
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.ResultCode, 1);
  });

  test("no MPESA_CALLBACK_SECRET configured at all also rejects (fails closed, not open)", async () => {
    delete process.env.MPESA_CALLBACK_SECRET;
    const res = await POST(request({}), { params: Promise.resolve({ secret: "anything" }) });
    assert.equal(res.status, 404);
  });

  test("the correct secret but an unparseable payload is rejected with 400, not a silent accept", async () => {
    const res = await POST(request({ not: "a callback" }), { params: Promise.resolve({ secret: REAL_SECRET }) });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.ResultCode, 1);
  });

  test("malformed JSON body with the correct secret is also rejected with 400", async () => {
    const req = new Request("https://example.invalid/api/mpesa/callback/x", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not valid json",
    });
    const res = await POST(req, { params: Promise.resolve({ secret: REAL_SECRET }) });
    assert.equal(res.status, 400);
  });
});

describe("staging secret gate (VERCEL_ENV=preview, header-based)", () => {
  test("on preview, the staging secret in the header passes the gate (reaches payload validation, not 404)", async () => {
    process.env.VERCEL_ENV = "preview";
    process.env.MPESA_CALLBACK_SECRET_STAGING = STAGING_SECRET;
    const res = await POST(previewRequest({ not: "a callback" }, STAGING_SECRET), { params: Promise.resolve({ secret: "via-relay" }) });
    // 400 (unparseable payload), not 404 — proves the header secret was accepted.
    assert.equal(res.status, 400);
  });

  test("on preview, the production secret in the header is rejected — the two secrets are not interchangeable", async () => {
    process.env.VERCEL_ENV = "preview";
    process.env.MPESA_CALLBACK_SECRET_STAGING = STAGING_SECRET;
    const res = await POST(previewRequest({}, REAL_SECRET), { params: Promise.resolve({ secret: "via-relay" }) });
    assert.equal(res.status, 404);
  });

  test("on preview with no MPESA_CALLBACK_SECRET_STAGING configured, rejects (fails closed, not open)", async () => {
    process.env.VERCEL_ENV = "preview";
    // MPESA_CALLBACK_SECRET_STAGING deliberately left unset.
    const res = await POST(previewRequest({}, STAGING_SECRET), { params: Promise.resolve({ secret: "via-relay" }) });
    assert.equal(res.status, 404);
  });

  test("on preview, a missing x-mpesa-callback-secret header is rejected (fails closed, not open)", async () => {
    process.env.VERCEL_ENV = "preview";
    process.env.MPESA_CALLBACK_SECRET_STAGING = STAGING_SECRET;
    const res = await POST(previewRequest({}), { params: Promise.resolve({ secret: "via-relay" }) });
    assert.equal(res.status, 404);
  });

  test("on preview, the correct secret in the URL path (old scheme) is NOT accepted — only the header counts now", async () => {
    process.env.VERCEL_ENV = "preview";
    process.env.MPESA_CALLBACK_SECRET_STAGING = STAGING_SECRET;
    // No header at all; secret only in the path, the way it worked before this change.
    const res = await POST(request({}), { params: Promise.resolve({ secret: STAGING_SECRET }) });
    assert.equal(res.status, 404);
  });

  test("outside preview (VERCEL_ENV unset, i.e. production), the production secret still works unchanged via the URL path", async () => {
    // VERCEL_ENV is unset by beforeEach — this guards against the preview branch
    // ever accidentally applying to Production.
    process.env.MPESA_CALLBACK_SECRET_STAGING = STAGING_SECRET;
    const res = await POST(request({ not: "a callback" }), { params: Promise.resolve({ secret: REAL_SECRET }) });
    assert.equal(res.status, 400);
  });

  test("outside preview, the staging secret is NOT accepted via the path", async () => {
    process.env.MPESA_CALLBACK_SECRET_STAGING = STAGING_SECRET;
    const res = await POST(request({}), { params: Promise.resolve({ secret: STAGING_SECRET }) });
    assert.equal(res.status, 404);
  });

  test("outside preview, a correct x-mpesa-callback-secret header does NOT bypass the path check — Production behavior is header-blind", async () => {
    // Guards the core safety property of this change: Production never reads
    // the header, so it cannot be tricked by one even if an attacker sends it.
    const res = await POST(previewRequest({ not: "a callback" }, REAL_SECRET), { params: Promise.resolve({ secret: "wrong-path-value" }) });
    assert.equal(res.status, 404);
  });
});
