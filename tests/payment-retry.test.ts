// Paying for an activity, start to finish: the real payment, status-check and callback routes run against the real
// database rules. Only Safaricom is simulated; no request leaves this computer.

import { test, before, beforeEach, afterEach, describe, mock } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb } from "./helpers/db";
import { fakeAdmin, fakeUserClient } from "./helpers/fake-admin";
import { ID, seedWorld } from "./helpers/seed";
import { nextReceipt, wallets } from "./helpers/payments";

const ENV = {
  MPESA_ENV: "sandbox",
  MPESA_CONSUMER_KEY: "test",
  MPESA_CONSUMER_SECRET: "test",
  MPESA_SHORTCODE: "174379",
  MPESA_PASSKEY: "test",
  MPESA_CALLBACK_SECRET: "test-callback-secret",
  MPESA_CALLBACK_URL: "https://example.invalid/api/mpesa/callback/test-callback-secret",
};
const PRICED = ID.A1;
const PHONE = "254700000000";

let db: PGlite;
let visitor: string | null;
let prompts: string[]; // checkout ids of the prompts "sent" to the phone
let pushFails: false | "refused" | "no answer" | "unreadable";
let queryAnswer: number | "processing" | "processing (4999)" | "down"; // what Safaricom says when asked about a prompt
const realFetch = globalThis.fetch;

type Route = (r: Request, c: { params: Promise<{ secret: string }> }) => Promise<Response>;
let stkPush: (r: Request) => Promise<Response>;
let callback: Route;

before(async () => {
  mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fakeUserClient(db, visitor) } });
  mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => fakeAdmin(db) } });
  mock.module("@/lib/auth", { namedExports: { getSessionProfile: async () => null } });
  const stop = () => {
    throw new Error("left the page");
  };
  mock.module("next/navigation", { namedExports: { redirect: stop, notFound: stop } });
  ({ POST: stkPush } = await import("../app/api/mpesa/stkpush/route"));
  ({ POST: callback } = (await import("../app/api/mpesa/callback/[secret]/route")) as { POST: Route });
});

beforeEach(async () => {
  mock.method(console, "error", () => {});
  Object.assign(process.env, ENV);
  db = await createTestDb();
  await seedWorld(db);
  await db.query("update activities set price = 1000, billing = 'month' where id = $1", [PRICED]);
  await db.query("insert into platform_settings (key, value) values ('payments_enabled', 'true') on conflict (key) do update set value = 'true'");
  visitor = ID.S7;
  prompts = [];
  pushFails = false;
  queryAnswer = "processing";
  globalThis.fetch = (async (input: unknown) => {
    const url = String(input);
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.includes("/oauth/")) return reply({ access_token: "test" });
    if (url.includes("/stkpushquery/")) {
      if (queryAnswer === "down") return reply({}, 503);
      if (queryAnswer === "processing") return reply({ errorCode: "500.001.1001" }, 500);
      return reply({ ResponseCode: "0", ResultCode: queryAnswer === "processing (4999)" ? "4999" : String(queryAnswer), ResultDesc: "test" });
    }
    if (pushFails === "refused") return reply({ errorMessage: "Safaricom said no" }, 400);
    if (pushFails === "no answer") throw new TypeError("connection lost");
    if (pushFails === "unreadable") return new Response("<html>", { status: 504 });
    prompts.push(`co-${prompts.length + 1}`);
    return reply({ ResponseCode: "0", CheckoutRequestID: prompts.at(-1), MerchantRequestID: `mr-${prompts.length}` });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  for (const k of Object.keys(ENV)) delete process.env[k];
});

async function pay() {
  const r = await stkPush(new Request("http://x", { method: "POST", body: JSON.stringify({ activityId: PRICED, phoneNumber: PHONE }) }));
  return { status: r.status, body: (await r.json()) as { error?: string; message?: string; transactionId?: string } };
}
/** Safaricom reporting a result to our callback address. */
async function report(checkout: string, resultCode: number, o: { amount?: number; secret?: string; receipt?: string } = {}) {
  const Item = [
    { Name: "Amount", Value: o.amount ?? 1000 },
    { Name: "MpesaReceiptNumber", Value: o.receipt ?? nextReceipt() },
    { Name: "PhoneNumber", Value: Number(PHONE) },
  ];
  const stkCallback = { CheckoutRequestID: checkout, MerchantRequestID: checkout.replace("co", "mr"), ResultCode: resultCode, ResultDesc: "test", ...(resultCode === 0 && { CallbackMetadata: { Item } }) };
  return callback(new Request("http://x", { method: "POST", body: JSON.stringify({ Body: { stkCallback } }) }), {
    params: Promise.resolve({ secret: o.secret ?? ENV.MPESA_CALLBACK_SECRET }),
  });
}
const enrolments = async (student: string = ID.S7) =>
  (await db.query<{ id: string; status: string; current_period_end: Date | null }>("select id, status, current_period_end from subscriptions where student_id = $1 and activity_id = $2", [student, PRICED])).rows;
const payments = async () => (await db.query<{ status: string }>("select status from payment_transactions order by created_at")).rows.map((r) => r.status);
async function credited(times: number) {
  const w = await wallets(db);
  assert.deepEqual([w.teacher(ID.T2), w.platform, w.ledgerRows], [700 * times, 300 * times, 2 * times]);
}

describe("paying for an activity", () => {
  test("a successful payment enrols the student once and credits 70/30 once, even if reported twice", async () => {
    assert.equal((await pay()).status, 200);
    assert.equal((await enrolments())[0].status, "pending_payment", "a prompt alone enrols nobody");
    await report("co-1", 0, { receipt: "TESTONCE01" });
    await report("co-1", 0, { receipt: "TESTONCE01" });
    assert.deepEqual((await enrolments()).map((e) => e.status), ["active"]);
    assert.deepEqual(await payments(), ["completed"]);
    await credited(1);
  });

  // 1032 is the student cancelling on the phone, 1037 no answer, 1 not enough money, 2001 a wrong PIN.
  for (const [what, code] of [["cancelled", 1032], ["unanswered", 1037], ["failed for lack of money", 1], ["failed on a wrong PIN", 2001]] as const) {
    test(`after a payment is ${what}, the student can pay again and is enrolled once`, async () => {
      await pay();
      const [before] = await enrolments();
      await report("co-1", code);
      assert.equal((await enrolments())[0].status, "pending_payment");
      await credited(0);

      assert.equal((await pay()).status, 200);
      await report("co-2", 0);
      const after = await enrolments();
      assert.deepEqual(after.map((e) => [e.id, e.status]), [[before.id, "active"]], "the same single enrolment");
      assert.deepEqual(await payments(), ["failed", "completed"], "both attempts stay on record");
      await credited(1);
    });
  }

  test("a student can fail several times and still pay", async () => {
    for (const n of [1, 2, 3]) {
      assert.equal((await pay()).status, 200);
      await report(`co-${n}`, 1032);
    }
    assert.equal((await pay()).status, 200);
    await report("co-4", 0);
    assert.deepEqual(await payments(), ["failed", "failed", "failed", "completed"]);
    assert.equal((await enrolments())[0].status, "active");
    await credited(1);
  });

  test("if Safaricom refuses to send the prompt, the student can try again", async () => {
    pushFails = "refused";
    assert.equal((await pay()).status, 502);
    pushFails = false;
    assert.equal((await pay()).status, 200);
    assert.deepEqual(await payments(), ["failed", "pending"]);
  });

  test("a late report about the failed attempt doesn't disturb the new one", async () => {
    await pay();
    await report("co-1", 1032);
    await pay();
    await report("co-1", 1032);
    assert.deepEqual(await payments(), ["failed", "pending"]);
    await report("co-2", 0);
    await report("co-1", 1032);
    assert.deepEqual(await payments(), ["failed", "completed"]);
    await credited(1);
  });
});

describe("duplicate attempts", () => {
  test("two requests at the same moment send one prompt and record one payment", async () => {
    const results = await Promise.all([pay(), pay()]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    assert.match(results.find((r) => r.status === 409)!.body.error!, /still confirming/);
    assert.equal(prompts.length, 1);
    assert.deepEqual(await payments(), ["pending"]);
    assert.equal((await enrolments()).length, 1);
  });

  for (const problem of ["no answer", "unreadable"] as const) {
    test(`if Safaricom gives ${problem === "unreadable" ? "an unreadable answer" : problem}, the prompt may be on the phone: no second one for 10 minutes`, async () => {
      pushFails = problem;
      assert.equal((await pay()).status, 502);
      assert.deepEqual(await payments(), ["pending"]);
      pushFails = false;
      assert.equal((await pay()).status, 409);
      assert.equal(prompts.length, 0);
    });
  }

  for (const answer of ["processing", "processing (4999)", "down"] as const) {
    test(`no second prompt while the first is unanswered (Safaricom: ${answer})`, async () => {
      await pay();
      queryAnswer = answer;
      assert.equal((await pay()).status, 409);
      assert.equal(prompts.length, 1);
      assert.deepEqual(await payments(), ["pending"]);
    });
  }

  test("if the first payment succeeded but we weren't told, trying again enrols without charging twice", async () => {
    const first = await pay();
    queryAnswer = 0;
    const again = await pay();
    assert.equal(again.status, 200);
    assert.equal(again.body.transactionId, first.body.transactionId);
    assert.match(again.body.message!, /haven't been charged again/);
    assert.equal(prompts.length, 1);
    assert.equal((await enrolments())[0].status, "active");
    await credited(1);
  });

  test("if the first payment was cancelled but we weren't told, trying again sends a new prompt", async () => {
    await pay();
    queryAnswer = 1032;
    assert.equal((await pay()).status, 200);
    assert.equal(prompts.length, 2);
    assert.deepEqual(await payments(), ["failed", "pending"]);
  });

  test("an attempt that was interrupted before any prompt stops blocking after 10 minutes", async () => {
    await pay();
    await report("co-1", 1032);
    const [{ id }] = await enrolments();
    const interrupted = (minutes: number) =>
      db.query(`insert into payment_transactions (subscription_id, student_id, teacher_id, amount, status, created_at) values ($1, $2, $3, 1000, 'pending', now() - make_interval(mins => $4))`, [id, ID.S7, ID.T2, minutes]);
    await interrupted(1);
    assert.equal((await pay()).status, 409);
    await db.query("delete from payment_transactions where status = 'pending'");
    await interrupted(11);
    assert.equal((await pay()).status, 200);
    assert.deepEqual((await payments()).sort(), ["expired", "failed", "pending"]);
  });

  test("a payment whose amount didn't match is held for checking, and isn't charged again", async () => {
    await pay();
    await report("co-1", 0, { amount: 1 });
    assert.deepEqual(await payments(), ["review"]);
    const again = await pay();
    assert.equal(again.status, 409);
    assert.match(again.body.error!, /contact support/);
    assert.equal(prompts.length, 1);
    assert.equal((await enrolments())[0].status, "pending_payment");
    await credited(0);
  });

  test("an enrolled student isn't charged again and stays enrolled", async () => {
    visitor = ID.S1;
    const start = await enrolments(ID.S1);
    const r = await pay();
    assert.equal(r.status, 409);
    assert.match(r.body.error!, /already enrolled/);
    assert.deepEqual([await enrolments(ID.S1), await payments(), prompts], [start, [], []]);
  });

  test("a student whose month has ended can pay for another, and keeps one enrolment", async () => {
    await pay();
    await report("co-1", 0);
    await db.query("update subscriptions set current_period_end = now() - interval '1 day' where student_id = $1", [ID.S7]);
    assert.equal((await pay()).status, 200);
    await report("co-2", 0);
    const [e, ...more] = await enrolments();
    assert.equal(more.length, 0);
    assert.ok(e.status === "active" && e.current_period_end! > new Date());
    await credited(2);
  });
});

describe("unauthorised activation through the website", () => {
  test("a forged callback with the wrong secret changes nothing", async () => {
    await pay();
    assert.equal((await report("co-1", 0, { secret: "guess" })).status, 404);
    assert.deepEqual(await payments(), ["pending"]);
    assert.equal((await enrolments())[0].status, "pending_payment");
    await credited(0);
  });

  test("signed-out and not-cleared visitors can't start a payment", async () => {
    visitor = null;
    assert.equal((await pay()).status, 401);
    visitor = ID.S3;
    assert.equal((await pay()).status, 403);
    assert.deepEqual([await payments(), prompts], [[], []]);
  });
});