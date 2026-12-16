// The whole incoming M-Pesa journey, including everything that can go wrong on the way: the real routes, scheduled
// check and administrator actions run against the real database rules. Safaricom and the mail server are simulated;
// no request leaves this computer.

import { test, before, beforeEach, afterEach, describe, mock } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, readMigration } from "./helpers/db";
import { fakeAdmin, fakeUserClient } from "./helpers/fake-admin";
import { ID, seedWorld } from "./helpers/seed";
import { attemptOn, nextReceipt, nothing, wallets } from "./helpers/payments";
import relay from "../cloudflare/mth-staging-callback-relay.js";
import { callbackUrlFor, checkMpesaConfig, mpesaConfigProblems } from "@/lib/mpesa-config";
import { phoneMatches } from "@/lib/mpesa-payments";
import { normalizeKenyanPhone } from "@/lib/phone";

const SECRET = "test-callback-secret-0123456789-abcdef";
const ENV = {
  MPESA_ENV: "sandbox",
  MPESA_CONSUMER_KEY: "key-value-1",
  MPESA_CONSUMER_SECRET: "secret-value-2",
  MPESA_SHORTCODE: "174379",
  MPESA_PASSKEY: "passkey-value-3-passkey-value-3-passkey-value-3",
  MPESA_CALLBACK_SECRET: SECRET,
  MPESA_CALLBACK_URL: `https://staging.example.test/api/mpesa/callback/${SECRET}?x-vercel-protection-bypass=bypass-value-4`,
  CRON_SECRET: "cron-value-5",
};
const PRICED = ID.A1;
const PHONE = "254700000000";
const REASON = "Found on the M-Pesa statement";

type Ctx = { params: Promise<{ secret: string; paymentId?: string }> };
let stkPush: (r: Request) => Promise<Response>;
let callback: (r: Request, c: Ctx) => Promise<Response>;
let paymentCallback: (r: Request, c: Ctx) => Promise<Response>;
let query: (r: Request, c: { params: Promise<{ transactionId: string }> }) => Promise<Response>;
let cron: (r: Request) => Promise<Response>;
let resolveReview: typeof import("../app/admin/payments/actions").resolveReview;
let checkMpesaSignIn: typeof import("../app/admin/settings/actions").checkMpesaSignIn;
let linkCandidates: typeof import("../lib/payment-review").linkCandidates;

let db: PGlite;
let visitor: string | null;
let prompts: { id: string; body: Record<string, unknown> }[];
let pushFails: false | "no answer";
let queryAnswer: number | "processing" | "down" | "wrong credentials";
let queries: number;
let signInWorks: boolean;
let mails: { to: string; subject: string; text: string; html: string }[];
let mailFails: boolean;
let mailMissing: string[];
let logged: string[];
const realFetch = globalThis.fetch;

before(async () => {
  mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fakeUserClient(db, visitor) } });
  mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => fakeAdmin(db) } });
  mock.module("@/lib/auth", { namedExports: { getSessionProfile: async () => null } });
  mock.module("@/lib/mailer", {
    namedExports: {
      missingMailerConfig: () => mailMissing,
      sendMail: async (m: (typeof mails)[number]) => {
        if (mailFails) throw new Error("mail server down");
        mails.push(m);
      },
    },
  });
  mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
  const stop = () => {
    throw new Error("left the page");
  };
  mock.module("next/navigation", { namedExports: { redirect: stop, notFound: stop } });
  ({ POST: stkPush } = await import("../app/api/mpesa/stkpush/route"));
  ({ POST: callback } = await import("../app/api/mpesa/callback/[secret]/route"));
  ({ POST: paymentCallback } = await import("../app/api/mpesa/callback/[secret]/[paymentId]/route"));
  ({ POST: query } = await import("../app/api/mpesa/query/[transactionId]/route"));
  ({ POST: cron } = await import("../app/api/cron/sweep-stale-stk-payments/route"));
  ({ resolveReview } = await import("../app/admin/payments/actions"));
  ({ checkMpesaSignIn } = await import("../app/admin/settings/actions"));
  ({ linkCandidates } = await import("../lib/payment-review"));
});

beforeEach(async () => {
  logged = [];
  mock.method(console, "error", (...a: unknown[]) => logged.push(a.map(String).join(" ")));
  Object.assign(process.env, ENV);
  db = await createTestDb();
  await seedWorld(db);
  await db.query("update activities set price = 1000, billing = 'month' where id = $1", [PRICED]);
  await db.query("insert into platform_settings (key, value) values ('payments_enabled', 'true') on conflict (key) do update set value = 'true'");
  visitor = ID.S7;
  prompts = [];
  pushFails = false;
  queryAnswer = "processing";
  queries = 0;
  signInWorks = true;
  mails = [];
  mailFails = false;
  mailMissing = [];
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.includes("/oauth/")) return signInWorks ? reply({ access_token: "test" }) : reply({ errorMessage: ENV.MPESA_CONSUMER_SECRET }, 400);
    if (url.includes("/stkpushquery/")) {
      queries++;
      if (queryAnswer === "down") return reply({}, 503);
      if (queryAnswer === "processing") return reply({ errorCode: "500.001.1001", errorMessage: "The transaction is being processed" }, 500);
      if (queryAnswer === "wrong credentials") return reply({ errorCode: "500.001.1001", errorMessage: "Wrong credentials" }, 500);
      return reply({ ResponseCode: "0", ResultCode: String(queryAnswer), ResultDesc: "test" });
    }
    if (!url.includes("/stkpush/")) throw new Error(`unexpected request to ${url}`);
    const id = `co-${prompts.length + 1}`;
    prompts.push({ id, body: JSON.parse(String(init?.body)) });
    if (pushFails) throw new TypeError("connection lost");
    return reply({ ResponseCode: "0", CheckoutRequestID: id, MerchantRequestID: id.replace("co", "mr") });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  mock.method(console, "error", () => {});
  for (const k of Object.keys(ENV)) delete process.env[k];
});

async function pay() {
  const r = await stkPush(new Request("http://x", { method: "POST", body: JSON.stringify({ activityId: PRICED, phoneNumber: PHONE }) }));
  return { status: r.status, body: (await r.json()) as { error?: string; message?: string; transactionId?: string } };
}
interface Report {
  amount?: number;
  receipt?: string;
  phone?: string | number | null;
  secret?: string;
  /** Report to the address given with prompt n, as Safaricom does, instead of the shared one. */
  toPrompt?: number;
  toPayment?: string;
}
async function report(checkout: string, resultCode: number, o: Report = {}) {
  const Item = [
    { Name: "Amount", Value: o.amount ?? 1000 },
    { Name: "MpesaReceiptNumber", Value: o.receipt ?? nextReceipt() },
    ...(o.phone === null ? [] : [{ Name: "PhoneNumber", Value: o.phone ?? Number(PHONE) }]),
  ];
  const stkCallback = {
    CheckoutRequestID: checkout,
    MerchantRequestID: checkout.replace("co", "mr"),
    ResultCode: resultCode,
    ResultDesc: "test",
    ...(resultCode === 0 && { CallbackMetadata: { Item } }),
  };
  const request = new Request("http://x", { method: "POST", body: JSON.stringify({ Body: { stkCallback } }) });
  const paymentId = o.toPayment ?? (o.toPrompt && new URL(String(prompts[o.toPrompt - 1].body.CallBackURL)).pathname.split("/").at(-1));
  const secret = o.secret ?? SECRET;
  return paymentId
    ? paymentCallback(request, { params: Promise.resolve({ secret, paymentId }) })
    : callback(request, { params: Promise.resolve({ secret }) });
}
async function sweep() {
  const r = await cron(new Request("http://x", { method: "POST", headers: { authorization: `Bearer ${ENV.CRON_SECRET}` } }));
  assert.equal(r.status, 200);
  return (await r.json()) as Record<string, number>;
}
const askAbout = async (id: string) => (await query(new Request("http://x", { method: "POST" }), { params: Promise.resolve({ transactionId: id }) })).json();

interface Payment {
  id: string;
  status: string;
  review_reason: string | null;
  provider_reference: string | null;
  confirmed_via: string | null;
  callback_amount: string | null;
}
const payments = async () =>
  (await db.query<Payment>("select id, status, review_reason, provider_reference, confirmed_via, callback_amount from payment_transactions order by created_at")).rows;
const states = async () => (await payments()).map((p) => (p.review_reason && p.status === "review" ? p.review_reason : p.status));
const enrolment = async () =>
  (await db.query<{ status: string }>("select status from subscriptions where student_id = $1 and activity_id = $2", [ID.S7, PRICED])).rows.map((s) => s.status);
const attention = async () => (await db.query<{ kind: string; reason: string; callback_id: number | null; already_covered: boolean }>("select * from payment_attention_items()")).rows;
/** Moves everything recorded so far back in time, as if that many minutes had passed. */
const pass = (minutes: number) =>
  db.exec(`set session_replication_role = replica;
    update payment_transactions set created_at = created_at - interval '${minutes} minutes', last_queried_at = last_queried_at - interval '${minutes} minutes',
      review_opened_at = review_opened_at - interval '${minutes} minutes', reconciliation_claimed_at = reconciliation_claimed_at - interval '${minutes} minutes';
    update payment_review_events set created_at = created_at - interval '${minutes} minutes';
    reset session_replication_role;`);
async function credited(times: number) {
  const w = await wallets(db);
  assert.deepEqual([w.teacher(ID.T2), w.platform, w.ledgerRows], [700 * times, 300 * times, 2 * times]);
}
async function settledOnce() {
  assert.deepEqual(await enrolment(), ["active"]);
  await credited(1);
}
async function decide(input: Partial<Parameters<typeof resolveReview>[0]> = {}) {
  const was = visitor;
  visitor = ID.ADMIN;
  const open = (await payments()).find((p) => p.status === "review");
  const result = await resolveReview({ kind: "payment", id: open?.id ?? "", decision: "approved", reason: REASON, receipt: "", paymentId: "", ...input });
  visitor = was;
  return result;
}

describe("settings check (issues 1 and 3)", () => {
  const live = {
    ...ENV,
    MPESA_ENV: "production",
    MPESA_SHORTCODE: "600123",
    MPESA_CALLBACK_URL: `https://www.moderntalenthub.online/api/mpesa/callback/${SECRET}`,
    VERCEL_ENV: "production",
  };
  const status = (env: Record<string, string | undefined>, name: string) => checkMpesaConfig(env).find((c) => c.name === name)!.status;

  test("a complete live setup and a complete test setup both pass", () => {
    assert.deepEqual(mpesaConfigProblems(live), []);
    assert.deepEqual(mpesaConfigProblems(ENV), []);
    assert.ok(checkMpesaConfig(live).every((c) => c.status === "ok"));
  });

  test("each setting that is absent, blank or only spaces is named as missing", () => {
    for (const name of Object.keys(ENV)) {
      for (const value of [undefined, "", "  "]) assert.equal(status({ ...live, [name]: value }, name), "missing", name);
    }
  });

  test("settings that would lose or break payments are caught", () => {
    const path = `/api/mpesa/callback/${SECRET}`;
    const wrong: [string, string][] = [
      ["MPESA_ENV", "live"],
      ["MPESA_ENV", "sandbox"], // on the live site
      ["MPESA_SHORTCODE", "174379"], // the sandbox number on the live site
      ["MPESA_SHORTCODE", "PAYBILL"],
      ["MPESA_PASSKEY", `${ENV.MPESA_PASSKEY}\n`],
      ["MPESA_CALLBACK_SECRET", "has/slash"],
      ["MPESA_CALLBACK_URL", "not an address"],
      ["MPESA_CALLBACK_URL", `http://www.moderntalenthub.online${path}`],
      ["MPESA_CALLBACK_URL", `https://moderntalenthub.online${path}`], // forwards to www
      ["MPESA_CALLBACK_URL", "https://www.moderntalenthub.online/api/mpesa/callback/another-secret"],
      ["MPESA_CALLBACK_URL", "https://www.moderntalenthub.online"],
    ];
    for (const [name, value] of wrong) {
      assert.equal(status({ ...live, [name]: value }, name), "wrong", `${name}=${value}`);
      assert.deepEqual(mpesaConfigProblems({ ...live, [name]: value }).includes(name), true);
    }
    assert.equal(status({ ...live, MPESA_CALLBACK_URL: `https://elsewhere.example${path}` }, "MPESA_CALLBACK_URL"), "check");
  });

  test("the result never contains a value or part of one", () => {
    for (const env of [live, ENV, { ...live, MPESA_CALLBACK_SECRET: "other-secret-value-9" }, { ...ENV, MPESA_PASSKEY: " spaced-value-8 " }]) {
      const shown = JSON.stringify(checkMpesaConfig(env)) + JSON.stringify(mpesaConfigProblems(env));
      for (const value of ["key-value", "secret-value", "passkey-value", "test-callback", "bypass-value", "cron-value", "600123", "spaced-value"]) {
        assert.ok(!shown.includes(value), value);
      }
    }
  });

  test("with a setting missing no prompt is sent and nothing is recorded; the log names it, the student doesn't see it", async () => {
    process.env.MPESA_PASSKEY = "";
    const r = await pay();
    assert.equal(r.status, 503);
    assert.doesNotMatch(r.body.error!, /MPESA/);
    assert.deepEqual([prompts, await payments(), await enrolment()], [[], [], []]);
    assert.ok(logged.some((l) => l.includes("MPESA_PASSKEY")));
    assert.ok(!logged.some((l) => l.includes("-value-")));
  });

  test("only an administrator can test the sign-in, and a failure never repeats what Safaricom said", async () => {
    for (const who of [null, ID.S7, ID.T2]) {
      visitor = who;
      assert.equal((await checkMpesaSignIn())!.ok, false);
    }
    visitor = ID.ADMIN;
    assert.equal((await checkMpesaSignIn())!.ok, true);
    signInWorks = false;
    const failed = await checkMpesaSignIn();
    assert.equal(failed!.ok, false);
    assert.ok(!JSON.stringify([failed, logged]).includes("-value-"));
    assert.deepEqual(prompts, []);
  });
});

describe("what is sent to Safaricom (issues 3, 4 and 6)", () => {
  test("each prompt carries its own callback address, keeping the bypass needed on Staging", async () => {
    const { body } = await pay();
    const sent = new URL(String(prompts[0].body.CallBackURL));
    assert.equal(sent.pathname, `/api/mpesa/callback/${SECRET}/${body.transactionId}`);
    assert.equal(sent.search, "?x-vercel-protection-bypass=bypass-value-4");
    assert.equal(callbackUrlFor("p1", "https://a.test/api/mpesa/callback/s/"), "https://a.test/api/mpesa/callback/s/p1");
    assert.equal(prompts[0].body.TransactionType, "CustomerPayBillOnline");
  });

  test("the time is Kenyan time whatever the server's time zone", async () => {
    const expected = new Date(Date.now() + 3 * 3600_000).toISOString().replace(/\D/g, "").slice(0, 12);
    await pay();
    assert.equal(String(prompts[0].body.Timestamp).slice(0, 10), expected.slice(0, 10));
    assert.match(String(prompts[0].body.Timestamp), /^\d{14}$/);
  });

  test("the student never receives the callback address", async () => {
    assert.ok(!JSON.stringify((await pay()).body).includes(SECRET));
  });
});

describe("the payer's number (issue 5)", () => {
  test("hidden digits are ignored; visible ones must agree", () => {
    const yes = ["254712345678", "0712345678", "2547*****678", "07123*****", "0712345***", "254712******", "******5678", "2547xxxxx678", "+254 712 *** 678", "254***678", "********", "", "a94a8fe5ccb19ba61c4c0873d391e987"];
    const no = ["254798765432", "0798765432", "2541*****678", "2547*****679", "0722000***", "254***679", "******5679", "999"];
    for (const n of yes) assert.equal(phoneMatches("254712345678", n), true, n);
    for (const n of no) assert.equal(phoneMatches("254712345678", n), false, n);
  });

  test("numbers typed as 1XXXXXXXX are accepted like 7XXXXXXXX", () => {
    assert.equal(normalizeKenyanPhone("112345678"), "254112345678");
    assert.equal(normalizeKenyanPhone("712345678"), "254712345678");
    assert.equal(normalizeKenyanPhone("212345678"), null);
  });

  for (const phone of ["2547*****000", "0700000***", null]) {
    test(`a correct payment reported with the number as ${phone} enrols the student`, async () => {
      await pay();
      await report("co-1", 0, { phone });
      await settledOnce();
    });
  }

  test("a different visible number still goes to review and enrols nobody", async () => {
    await pay();
    await report("co-1", 0, { phone: "2547*****111" });
    assert.deepEqual(await states(), ["phone_mismatch"]);
    assert.deepEqual(await enrolment(), ["pending_payment"]);
    await credited(0);
  });
});

describe("Safaricom's reply to our request is lost (issue 6)", () => {
  beforeEach(async () => {
    pushFails = "no answer";
    const r = await pay();
    assert.equal(r.status, 502);
    assert.ok(r.body.transactionId, "the page can go on watching it");
    pushFails = false;
  });

  test("the confirmation still finds the payment and enrols once, even if repeated", async () => {
    await report("co-1", 0, { toPrompt: 1, receipt: "LOSTREPLY1" });
    await report("co-1", 0, { toPrompt: 1, receipt: "LOSTREPLY1" });
    await settledOnce();
  });

  test("a reported failure lets the student try again", async () => {
    await report("co-1", 1032, { toPrompt: 1 });
    assert.deepEqual(await states(), ["failed"]);
    assert.equal((await pay()).status, 200);
  });

  test("with no confirmation, no second prompt goes out: after 10 minutes a person has to look", async () => {
    assert.equal((await pay()).status, 409);
    await pass(11);
    assert.equal((await pay()).status, 409);
    assert.deepEqual(await states(), ["prompt_unconfirmed"]);
    await pass(60 * 24);
    assert.equal((await pay()).status, 409);
    assert.equal(prompts.length, 1);
  });

  test("a confirmation arriving after that still settles it without anyone's help", async () => {
    await pass(11);
    await sweep();
    assert.deepEqual(await states(), ["prompt_unconfirmed"]);
    await report("co-1", 0, { toPrompt: 1 });
    await settledOnce();
    assert.deepEqual(await attention(), []);
  });

  test("the amount is still checked, and a wrong secret still gets nothing", async () => {
    assert.equal((await report("co-1", 0, { toPrompt: 1, secret: "guess" })).status, 404);
    assert.deepEqual(await states(), ["pending"]);
    await report("co-1", 0, { toPrompt: 1, amount: 1 });
    assert.deepEqual(await states(), ["amount_mismatch"]);
    await credited(0);
  });

  test("a payment's address only works for that payment's own request", async () => {
    await report("co-1", 1032, { toPrompt: 1 });
    const { body } = await pay(); // co-2, whose id is known
    await report("co-999", 0, { toPayment: body.transactionId });
    await report("co-999", 0, { toPayment: "not-an-id" });
    assert.deepEqual(await states(), ["failed", "pending"]);
    assert.deepEqual((await attention()).map((a) => [a.kind, a.reason]), [["callback", "unmatched"]], "kept for an administrator, once");
  });
});

describe("success reported after failure (issue 7)", () => {
  beforeEach(async () => {
    await pay();
    await report("co-1", 1037);
    assert.deepEqual(await states(), ["failed"]);
    await report("co-1", 0, { receipt: "AFTERFAIL1" });
  });

  test("it goes to review, and the student can't be charged again meanwhile", async () => {
    assert.deepEqual(await states(), ["paid_after_failure"]);
    const again = await pay();
    assert.equal(again.status, 409);
    assert.match(again.body.error!, /being checked/);
    assert.equal(prompts.length, 1);
    await credited(0);
  });

  test("approving it enrols the student once, with M-Pesa's receipt", async () => {
    assert.deepEqual(await decide(), { ok: true, message: "Decision saved." });
    await settledOnce();
    const [p] = await payments();
    assert.deepEqual([p.status, p.confirmed_via, p.provider_reference], ["completed", "admin", "AFTERFAIL1"]);
  });

  test("after a refund the student can pay again, and a repeat of the old confirmation changes nothing", async () => {
    assert.equal((await decide({ decision: "refunded" })).ok, true);
    await report("co-1", 0, { receipt: "AFTERFAIL1" });
    assert.deepEqual(await states(), ["failed"]);
    assert.deepEqual(await attention(), []);
    assert.equal((await pay()).status, 200);
    await report("co-2", 0);
    await settledOnce();
  });
});

test("paid on a retry, then the first attempt turns out to be paid too: one enrolment, and only a refund is offered", async () => {
  await pay();
  await report("co-1", 1037);
  await pay();
  await report("co-2", 0);
  await report("co-1", 0, { receipt: "PAIDTWICE1" });
  await settledOnce();
  assert.deepEqual((await attention()).map((a) => [a.reason, a.already_covered]), [["paid_after_failure", true]]);
  assert.match((await decide()).message, /already enrolled through another payment/);
  assert.equal((await decide({ decision: "refunded" })).ok, true);
  await settledOnce();
});

test("an old expired attempt paid after a newer one is held as a double payment, however we hear of it", async () => {
  for (const how of ["callback", "status check"]) {
    await pay();
    await db.query("update payment_transactions set status = 'expired' where status = 'pending'");
    await pay();
    await report(prompts.at(-1)!.id, 0);
    const before = await wallets(db);
    if (how === "callback") await report(prompts.at(-2)!.id, 0);
    else {
      queryAnswer = 0;
      await pass(5);
      await sweep();
    }
    assert.equal((await states()).filter((s) => s === "double_payment").length, 1, how);
    assert.deepEqual(await wallets(db), before, how);
    await decide({ decision: "refunded" });
    await db.query("update subscriptions set current_period_end = now() - interval '1 day' where student_id = $1", [ID.S7]);
  }
});

test("a mismatch reported for an expired attempt is kept for review instead of being lost", async () => {
  await pay();
  await db.query("update payment_transactions set status = 'expired'");
  await report("co-1", 0, { amount: 5 });
  assert.deepEqual(await states(), ["amount_mismatch"]);
});

describe("no final answer (issues 8 and 10)", () => {
  beforeEach(async () => {
    await pay();
  });

  test("the scheduled check settles a lost confirmation within minutes", async () => {
    queryAnswer = 0;
    assert.equal((await sweep()).candidates, 0, "a prompt just sent is left alone");
    await pass(4);
    const result = await sweep();
    assert.deepEqual([result.candidates, result.completed], [1, 1]);
    await settledOnce();
  });

  test("the student's own page can get it checked, without flooding Safaricom", async () => {
    const [{ id }] = await payments();
    assert.equal((await askAbout(id)).status, "pending");
    for (let i = 0; i < 5; i++) await askAbout(id);
    assert.equal(queries, 1);
    await pass(1);
    queryAnswer = 0;
    assert.equal((await askAbout(id)).status, "completed");
    await settledOnce();
  });

  test("another student can't ask about it", async () => {
    const [{ id }] = await payments();
    visitor = ID.S1;
    assert.ok((await askAbout(id)).error);
    assert.equal(queries, 0);
  });

  for (const answer of ["processing", "down", "wrong credentials"] as const) {
    test(`after 2 hours of "${answer}" it goes to review instead of waiting for ever`, async () => {
      queryAnswer = answer;
      await pass(119);
      await sweep();
      assert.deepEqual(await states(), ["pending"]);
      await pass(6);
      assert.equal((await sweep()).review, 1);
      assert.deepEqual(await states(), ["no_result"]);
      assert.equal((await pay()).status, 409);
    });
  }

  test("if the answer comes after that, it settles by itself", async () => {
    await pass(130);
    await sweep();
    const asked = queries;
    await pass(10);
    await sweep();
    assert.equal(queries, asked, "asked about hourly, not every few minutes");
    await pass(60);
    queryAnswer = 0;
    await sweep();
    await settledOnce();
  });

  test("a late failure answer frees the student to pay again", async () => {
    await pass(130);
    await sweep();
    await report("co-1", 1032);
    assert.deepEqual(await states(), ["failed"]);
    assert.equal((await pay()).status, 200);
  });

  test("a payment that was never answered isn't asked about for ever", async () => {
    await pass(130);
    await sweep();
    await pass(60 * 24 * 4);
    const asked = queries;
    await sweep();
    assert.equal(queries, asked);
    assert.deepEqual(await states(), ["no_result"]);
  });
});

describe("confirmed by a status check first (issue 11)", () => {
  beforeEach(async () => {
    const { body } = await pay();
    queryAnswer = 0;
    await askAbout(body.transactionId!);
    const [p] = await payments();
    assert.deepEqual([p.status, p.confirmed_via, p.provider_reference], ["completed", "query", null]);
  });

  test("the receipt is added when the confirmation arrives, once, and nothing is credited twice", async () => {
    await report("co-1", 0, { receipt: "LATERCPT01" });
    await report("co-1", 0, { receipt: "LATERCPT02" });
    assert.equal((await payments())[0].provider_reference, "LATERCPT01");
    await settledOnce();
  });

  test("if the confirmation shows a different amount, an administrator is told", async () => {
    await report("co-1", 0, { amount: 10 });
    assert.deepEqual((await attention()).map((a) => a.reason), ["amount_mismatch"]);
    assert.equal((await payments())[0].provider_reference, null);
  });

  test("a completed payment can't be changed in any other way", async () => {
    const svc = attemptOn(db);
    const [{ id }] = await payments();
    for (const set of [
      "provider_reference = 'X', callback_amount = 5",
      "provider_reference = 'X'",
      "provider_reference = 'X', callback_amount = 1000, status = 'failed'",
      "provider_reference = 'X', callback_amount = 1000, confirmed_via = 'callback'",
      "provider_reference = 'X', callback_amount = 1000, teacher_share = 1000",
      "callback_amount = 1000",
    ]) {
      assert.equal((await svc("service", `update payment_transactions set ${set} where id = $1`, [id])).ok, false, set);
    }
  });
});

test("the confirmation, the scheduled check and the student's page arriving together credit once", async () => {
  const { body } = await pay();
  await pass(5);
  queryAnswer = 0;
  await Promise.all([report("co-1", 0, { receipt: "SAMETIME01" }), sweep(), askAbout(body.transactionId!), report("co-1", 0, { receipt: "SAMETIME01" }), sweep()]);
  await settledOnce();
  assert.deepEqual(await states(), ["completed"]);
  assert.equal((await payments())[0].provider_reference, "SAMETIME01");
});

describe("administrator review (issue 9)", () => {
  const mismatch = async () => {
    await pay();
    await report("co-1", 0, { phone: "254711111111", receipt: "REVIEWED01" });
  };

  test("only an administrator can decide", async () => {
    await mismatch();
    const [{ id }] = await payments();
    for (const who of [null, ID.S7, ID.T2]) {
      visitor = who;
      assert.equal((await resolveReview({ kind: "payment", id, decision: "approved", reason: REASON, receipt: "", paymentId: "" })).ok, false);
    }
    // Nor through the database function, whoever it is told is deciding.
    for (const who of [ID.S7, ID.T2]) {
      const r = await fakeAdmin(db).rpc("admin_resolve_payment", { p_payment_id: id, p_admin_id: who, p_decision: "approved", p_reason: REASON, p_receipt: null });
      assert.match(r.error!.message, /Administrator access/);
    }
    assert.deepEqual(await states(), ["phone_mismatch"]);
    await credited(0);
  });

  test("a reason is required, and a decision is made once even if two arrive together", async () => {
    await mismatch();
    assert.match((await decide({ reason: "ok" })).message, /10 characters/);
    assert.equal((await decide({ decision: "dismissed" })).ok, false);
    const [{ id }] = await payments();
    const both = await Promise.all([decide({ id }), decide({ id }), decide({ id, decision: "not_paid" })]);
    assert.equal(both.filter((r) => r.ok).length, 1);
    await settledOnce();
    const events = await db.query<{ admin_id: string; decision: string; reason: string }>("select admin_id, decision, reason from payment_review_events");
    assert.deepEqual(events.rows, [{ admin_id: ID.ADMIN, decision: "approved", reason: REASON }]);
  });

  test("a wrong amount can be refunded but never approved", async () => {
    await pay();
    await report("co-1", 0, { amount: 500 });
    assert.match((await decide()).message, /different from the price/);
    await credited(0);
    assert.equal((await decide({ decision: "refunded" })).ok, true);
    assert.equal((await pay()).status, 200);
  });

  test("when M-Pesa gave no receipt, a real and unused one must be typed in", async () => {
    await pay();
    await report("co-1", 0, { receipt: "USEDBEFORE" });
    await db.query("update subscriptions set current_period_end = now() - interval '1 day' where student_id = $1", [ID.S7]);
    await pay();
    await pass(130);
    await sweep();
    assert.match((await decide()).message, /Enter the M-Pesa receipt/);
    assert.match((await decide({ receipt: "!!" })).message, /Enter the M-Pesa receipt/);
    assert.match((await decide({ receipt: "usedbefore" })).message, /already belongs to another payment/);
    await credited(1);
    assert.equal((await decide({ receipt: " newreceipt " })).ok, true);
    await credited(2);
    assert.deepEqual((await payments()).map((p) => p.provider_reference), ["USEDBEFORE", "NEWRECEIPT"]);
  });

  test("\"not paid\" frees the student to pay again", async () => {
    await pay();
    await pass(130);
    await sweep();
    assert.equal((await decide({ decision: "not_paid" })).ok, true);
    assert.equal((await pay()).status, 200);
    await report("co-2", 0);
    await settledOnce();
  });

  describe("confirmations that match no payment", () => {
    beforeEach(async () => {
      pushFails = "no answer";
      await pay();
      pushFails = false;
      await report("co-1", 0, { receipt: "UNMATCHED1" }); // to the shared address, so nothing says which payment
      await report("co-1", 0, { receipt: "UNMATCHED1" });
    });
    const item = async () => ({ kind: "callback" as const, id: String((await attention()).find((a) => a.kind === "callback")!.callback_id) });

    test("it is listed once, and linking it to the payment enrols the student once", async () => {
      assert.equal((await attention()).length, 1);
      const [candidate, ...more] = await linkCandidates(fakeAdmin(db), 1000);
      assert.equal(more.length, 0);
      assert.equal((await linkCandidates(fakeAdmin(db), 999)).length, 0);
      const open = await item();
      const both = await Promise.all([decide({ ...open, paymentId: candidate.id }), decide({ ...open, paymentId: candidate.id })]);
      assert.equal(both.filter((r) => r.ok).length, 1);
      await settledOnce();
      assert.equal((await payments())[0].provider_reference, "UNMATCHED1");
      assert.deepEqual(await attention(), []);
    });

    test("it can't be linked to the wrong payment", async () => {
      const open = await item();
      assert.match((await decide({ ...open })).message, /Choose the payment/);
      await report("co-1", 1032, { toPrompt: 1 });
      const { body } = await pay(); // a different request
      assert.match((await decide({ ...open, paymentId: body.transactionId })).message, /different M-Pesa request/);
      await db.query("update activities set price = 50 where id = $1", [PRICED]);
      await report("co-2", 1032);
      pushFails = "no answer";
      const cheaper = await pay();
      assert.match((await decide({ ...open, paymentId: cheaper.body.transactionId })).message, /different from that payment/);
      await credited(0);
    });

    test("it can be closed as refunded or not ours, once", async () => {
      const open = await item();
      assert.equal((await decide({ ...open, decision: "dismissed" })).ok, true);
      assert.deepEqual(await attention(), []);
      assert.match((await decide({ ...open, decision: "refunded" })).message, /already been dealt with/);
      await credited(0);
    });
  });
});

describe("alerts (issue 12)", () => {
  const broken = async () => {
    await pay();
    await report("co-1", 0, { amount: 5, receipt: "SECRETRCPT" });
  };

  test("one email per problem, a reminder each day, and none once it is dealt with", async () => {
    assert.equal((await sweep()).alerted, 0);
    await broken();
    assert.equal((await sweep()).alerted, 1);
    await sweep();
    assert.equal(mails.length, 1);
    await pass(60 * 24);
    await sweep();
    await sweep();
    assert.equal(mails.length, 2);
    await decide({ decision: "refunded" });
    await pass(60 * 24);
    await sweep();
    assert.equal(mails.length, 2);
  });

  test("it says what is wrong and where to go, with nobody's details", async () => {
    await broken();
    await report("co-77", 0);
    await sweep();
    const [mail] = mails;
    assert.match(mail.subject, /^\[TEST\] 2 M-Pesa payments need checking$/);
    assert.match(mail.text, /\/admin\/payments/);
    assert.match(mail.text, /isn't on any payment/);
    for (const detail of [PHONE, "SECRETRCPT", "co-", SECRET, "1000"]) assert.ok(!JSON.stringify(mail).includes(detail), detail);
  });

  test("two checks running together send one email", async () => {
    await broken();
    await Promise.all([sweep(), sweep()]);
    assert.equal(mails.length, 1);
  });

  test("a mail failure doesn't stop payments being checked, and the alert is tried again", async () => {
    await broken();
    mailFails = true;
    assert.equal((await sweep()).alerted, 0);
    mailFails = false;
    assert.equal((await sweep()).alerted, 1);
    mailMissing = ["SMTP_PASS"];
    await report("co-77", 0);
    assert.equal((await sweep()).alerted, 0);
    assert.ok(logged.some((l) => l.includes("SMTP_PASS")));
  });
});

describe("the database holds even if the website is wrong", () => {
  let id: string;
  let svc: ReturnType<typeof attemptOn>;
  beforeEach(async () => {
    await pay();
    await report("co-1", 0, { phone: "254711111111", receipt: "ATTACK0001" });
    [{ id }] = await payments();
    svc = attemptOn(db);
  });

  test("nobody can call the decision functions or read the records from a browser, not even an administrator", async () => {
    for (const actor of ["anon", { id: ID.S7 }, { id: ID.T2 }, { id: ID.ADMIN }] as const) {
      for (const sql of [
        `select admin_resolve_payment('${id}', '${ID.ADMIN}', 'approved', '${REASON}', null)`,
        `select admin_resolve_callback(1, '${ID.ADMIN}', 'dismissed', '${REASON}', null)`,
        "select * from payment_attention_items()",
        `select payment_already_covered('${id}')`,
        "select * from payment_review_events",
        "select * from payment_alerts_sent",
        `insert into payment_review_events (payment_transaction_id, admin_id, decision, reason) values ('${id}', '${ID.ADMIN}', 'approved', '${REASON}')`,
      ]) {
        assert.ok(nothing(await svc(actor, sql)), sql);
      }
    }
    assert.equal((await svc({ id: ID.ADMIN }, "select review_reason from payment_transactions")).ok, false);
  });

  test("the server itself can't complete, close or forge a decision on a payment under review", async () => {
    const complete = "status = 'completed', result_code = 0, provider_reference = 'ATTACK0001', callback_amount = 1000";
    for (const sql of [
      `update payment_transactions set ${complete}, confirmed_via = 'admin' where id = '${id}'`,
      `update payment_transactions set ${complete}, confirmed_via = 'callback' where id = '${id}'`,
      `update payment_transactions set ${complete}, confirmed_via = 'query' where id = '${id}'`,
      `update payment_transactions set status = 'failed', result_code = 1 where id = '${id}'`,
      `update payment_transactions set status = 'pending' where id = '${id}'`,
      `update payment_transactions set review_reason = 'no_result' where id = '${id}'`,
      `insert into payment_review_events (payment_transaction_id, admin_id, decision, reason, receipt) values ('${id}', '${ID.ADMIN}', 'approved', '${REASON}', 'ATTACK0001')`,
      `update subscriptions set status = 'active' where student_id = '${ID.S7}'`,
    ]) {
      assert.equal((await svc("service", sql)).ok, false, sql);
    }
    await credited(0);
  });

  test("a failed payment can't be reopened without M-Pesa reporting success", async () => {
    await decide({ decision: "not_paid" });
    for (const set of ["status = 'review'", "status = 'review', review_reason = 'other', result_code = 0", "status = 'review', review_reason = 'paid_after_failure', result_code = 1", "status = 'completed', result_code = 0, confirmed_via = 'admin'"]) {
      assert.equal((await svc("service", `update payment_transactions set ${set} where id = $1`, [id])).ok, false, set);
    }
  });

  test("a decision only counts for the review it was made in", async () => {
    await decide({ decision: "not_paid" });
    await pass(1);
    await report("co-1", 0, { receipt: "ATTACK0002" });
    assert.deepEqual(await states(), ["paid_after_failure"]);
    assert.equal((await svc("service", "update payment_transactions set status = 'failed' where id = $1", [id])).ok, false);
    assert.equal((await attention()).length, 1);
  });

  test("decisions can't be edited or deleted, even by the database owner", async () => {
    await decide({ decision: "refunded" });
    for (const sql of ["update payment_review_events set reason = 'something else'", "delete from payment_review_events", "truncate payment_review_events"]) {
      await assert.rejects(db.query(sql), sql);
    }
  });
});

describe("nothing Safaricom writes can leak (its text may repeat the callback address and the secrets in it)", () => {
  const MARKER = "RAW-PROVIDER-TEXT";
  const FORBIDDEN = [
    MARKER,
    SECRET,
    "bypass-value-4",
    "x-vercel-protection-bypass",
    "/api/mpesa/callback",
    "staging.example.test",
    ENV.MPESA_CONSUMER_KEY,
    ENV.MPESA_CONSUMER_SECRET,
    ENV.MPESA_PASSKEY,
  ];
  // Everything we hold that must stay secret, as a careless or hostile reply would repeat it.
  const hostile = () =>
    `${MARKER} Bad Request - Invalid CallBackURL ${prompts.at(-1)?.body.CallBackURL ?? ENV.MPESA_CALLBACK_URL} ${Object.values(ENV).join(" ")}`;
  const clean = (what: string, value: unknown) => {
    const shown = value instanceof Error ? `${value.message} ${value.stack} ${JSON.stringify(value)}` : typeof value === "string" ? value : JSON.stringify(value);
    for (const f of FORBIDDEN) assert.ok(!shown.includes(f), `${what} contains ${f === MARKER ? "Safaricom's own text" : `"${f.slice(0, 12)}..."`}`);
  };

  let output: string[];
  beforeEach(() => {
    output = [];
    for (const method of ["error", "warn", "log", "info", "debug"] as const) {
      mock.method(console, method, (...a: unknown[]) => output.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : String(x))).join(" ")));
    }
  });
  afterEach(() => {
    for (const method of ["warn", "log", "info", "debug"] as const) mock.method(console, method, () => {});
  });

  /** Answers one kind of request with `body`; everything else as usual. */
  function safaricomSays(part: "/oauth/" | "/stkpush/" | "/stkpushquery/" | "/b2c/", body: () => unknown, status: number) {
    const usual = globalThis.fetch;
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      if (!String(input).includes(part)) return usual(input as string, init);
      if (part === "/stkpush/") prompts.push({ id: "refused", body: JSON.parse(String(init?.body)) });
      const b = body();
      if (b instanceof Error) throw b;
      return new Response(typeof b === "string" ? b : JSON.stringify(b), { status });
    }) as typeof fetch;
  }
  /** Everything kept or shown anywhere: logs, payments, confirmations, the admin list and emails. */
  async function nothingLeaked() {
    clean("the log", output.join("\n"));
    clean("a payment", (await db.query("select * from payment_transactions")).rows);
    clean("a stored confirmation", (await db.query("select * from mpesa_callbacks")).rows);
    clean("the admin list", (await db.query("select * from payment_attention_items()")).rows);
    clean("an email", mails);
  }

  const replies: [string, () => unknown, number][] = [
    ["an error message", () => ({ errorCode: "400.002.02", errorMessage: hostile() }), 400],
    ["a description", () => ({ ResponseCode: "1", ResponseDescription: hostile() }), 200],
    ["its code fields", () => ({ errorCode: hostile(), ResponseCode: hostile(), errorMessage: "no" }), 400],
    ["a code that is one of our secrets", () => ({ errorCode: SECRET, errorMessage: "no" }), 400],
    ["nested data", () => ({ errorMessage: { detail: hostile() }, errorCode: [hostile()] }), 400],
    ["a code that can't be read as text", () => ({ errorMessage: hostile(), errorCode: { toString: hostile() }, ResponseCode: { toString: null } }), 500],
    ["a web page instead of data", () => `<html>${hostile()}</html>`, 502],
    ["a reply with no request id", () => ({ ResponseCode: "0", ResponseDescription: hostile() }), 200],
    ["a connection error", () => new TypeError("fetch failed", { cause: new Error(hostile()) }), 0],
    ["a connection error's message", () => new TypeError(hostile()), 0],
  ];

  for (const [name, body, status] of replies) {
    test(`payment request refused or lost, with secrets in ${name}: neither the student nor the log sees them`, async () => {
      safaricomSays("/stkpush/", body, status);
      const r = await pay();
      assert.equal(r.status, 502);
      clean("the student's message", r.body);
      assert.match(r.body.error!, /haven't been charged|still confirming/);
      assert.ok(output.length > 0, "the failure is still logged");
      await nothingLeaked();
    });

    test(`sign-in refused, with secrets in ${name}`, async () => {
      safaricomSays("/oauth/", body, status || 500);
      const r = await pay();
      assert.equal(r.status, 502);
      clean("the student's message", r.body);
      visitor = ID.ADMIN;
      clean("the administrator's message", await checkMpesaSignIn());
      await nothingLeaked();
    });

    test(`status check fails, with secrets in ${name}`, async () => {
      const { body: started } = await pay();
      safaricomSays("/stkpushquery/", body, status || 500);
      clean("the student's answer", await askAbout(started.transactionId!));
      await pass(5);
      clean("the scheduled check's answer", await sweep());
      await nothingLeaked();
    });
  }

  test("a refusal keeps only the code, and the student can pay again", async () => {
    const usual = globalThis.fetch;
    safaricomSays("/stkpush/", () => ({ errorCode: "400.002.02", errorMessage: hostile() }), 400);
    const r = await pay();
    assert.equal(r.body.error, "M-Pesa couldn't send the payment request. You haven't been charged. Check the phone number and try again, or contact support.");
    assert.ok(output.some((l) => l.includes("HTTP 400, code 400.002.02")));
    assert.deepEqual(await states(), ["failed"]);
    globalThis.fetch = usual;
    assert.equal((await pay()).status, 200);
  });

  for (const code of [1032, 1037, 2001, 9999]) {
    test(`result ${code} with secrets in its description is recorded in our words, from a status check or a confirmation`, async () => {
      const first = await pay();
      safaricomSays("/stkpushquery/", () => ({ ResponseCode: "0", ResultCode: String(code), ResultDesc: hostile(), ResponseDescription: hostile() }), 200);
      clean("the student's answer", await askAbout(first.body.transactionId!));
      assert.deepEqual(await states(), ["failed"]);
      const second = await pay();
      const stkCallback = { CheckoutRequestID: "co-2", MerchantRequestID: "mr-2", ResultCode: code, ResultDesc: hostile() };
      const request = new Request("http://x", { method: "POST", body: JSON.stringify({ Body: { stkCallback } }) });
      clean("our reply", await (await paymentCallback(request, { params: Promise.resolve({ secret: SECRET, paymentId: second.body.transactionId! }) })).json());
      assert.deepEqual(await states(), ["failed", "failed"]);
      const kept = (await db.query<{ result_code: number; result_desc: string }>("select result_code, result_desc from payment_transactions")).rows;
      assert.ok(kept.every((k) => k.result_code === code && k.result_desc.length > 0));
      const stored = (await db.query<{ code: string }>("select payload #>> '{Body,stkCallback,ResultCode}' as code from mpesa_callbacks")).rows;
      assert.ok(stored.length > 0 && stored.every((s) => s.code === String(code)), "the code is still on record");
      await nothingLeaked();
    });
  }

  test("a successful confirmation with secrets in its description still enrols the student and leaks nothing", async () => {
    await pay();
    const Item = [{ Name: "Amount", Value: 1000 }, { Name: "MpesaReceiptNumber", Value: "LEAKTEST01" }, { Name: "PhoneNumber", Value: Number(PHONE) }];
    const stkCallback = { CheckoutRequestID: "co-1", MerchantRequestID: "mr-1", ResultCode: 0, ResultDesc: hostile(), CallbackMetadata: { Item } };
    await callback(new Request("http://x", { method: "POST", body: JSON.stringify({ Body: { stkCallback } }) }), { params: Promise.resolve({ secret: SECRET }) });
    await settledOnce();
    const { rows } = await db.query<{ receipt: string }>("select mpesa_callback_item(payload, 'MpesaReceiptNumber') as receipt from mpesa_callbacks");
    assert.ok(rows.length > 0 && rows.every((x) => x.receipt === "LEAKTEST01"), "the evidence an administrator needs is kept");
    await nothingLeaked();
  });

  test("a crash while a confirmation is being handled, or a wrong secret, leaks nothing", async () => {
    await pay();
    const send = (secret: string, body: string) => callback(new Request(ENV.MPESA_CALLBACK_URL, { method: "POST", body }), { params: Promise.resolve({ secret }) });
    const paid = JSON.stringify({ Body: { stkCallback: { CheckoutRequestID: "co-1", ResultCode: 0, ResultDesc: hostile(), CallbackMetadata: { Item: [{ Name: "Amount", Value: 1000 }] } } } });
    for (const [secret, body] of [["wrong-secret", paid], [SECRET, hostile()], [SECRET, JSON.stringify({ text: hostile() })]]) {
      clean("our reply", await (await send(secret, body)).json());
    }
    await db.exec("alter function payment_already_covered(uuid) rename to payment_already_covered_gone");
    clean("our reply", await (await send(SECRET, paid)).json());
    await db.exec("alter function payment_already_covered_gone(uuid) rename to payment_already_covered");
    assert.ok(output.some((l) => l.includes("[mpesa callback]")));
    await nothingLeaked();
  });

  test("payout refusals and results keep only codes too", async () => {
    const { initiateB2CPayout, B2CAmbiguousError } = await import("@/lib/mpesa");
    const { parseB2CCallback } = await import("@/lib/mpesa-withdrawals");
    const extra = { MPESA_INITIATOR_NAME: "init", MPESA_SECURITY_CREDENTIAL: "credential-value-6", MPESA_B2C_RESULT_URL: `https://x.test/${SECRET}`, MPESA_B2C_TIMEOUT_URL: `https://x.test/${SECRET}` };
    Object.assign(process.env, extra);
    try {
      const usual = globalThis.fetch;
      for (const [name, body, status] of replies) {
        if (name === "a reply with no request id") continue; // accepted: not a refusal
        globalThis.fetch = usual;
        safaricomSays("/b2c/", body, status || 500);
        await assert.rejects(initiateB2CPayout({ phoneNumber: PHONE, amount: 10, remarks: "x", originatorConversationId: "a" }), (e: Error) => {
          assert.equal(e instanceof B2CAmbiguousError, name !== "a description", "only a clear refusal may return the money to the wallet");
          clean(`the payout error (${name})`, e);
          return true;
        });
      }
    } finally {
      for (const k of Object.keys(extra)) delete process.env[k];
    }
    const parsed = parseB2CCallback({ Result: { ConversationID: "c", ResultCode: 2001, ResultDesc: hostile() } });
    assert.equal(parsed!.resultCode, 2001);
    clean("the payout result", parsed);
  });
});

describe("a Preview behind the Cloudflare relay", () => {
  const STAGING_SECRET = "ab12".repeat(16);
  const RELAY = "https://mth-staging-callback-relay.moderntalentshub.workers.dev";
  const PATH = `/api/mpesa/callback/${STAGING_SECRET}`;
  const PREVIEW = { VERCEL_ENV: "preview", MPESA_CALLBACK_SECRET_STAGING: STAGING_SECRET, MPESA_CALLBACK_URL: RELAY + PATH };
  const worker = { CALLBACK_PATH: PATH, VERCEL_BYPASS_SECRET: "bypass-value-6" };
  const SITE = "https://modern-talent-hub-eeo5-git-relea-6e6ec8-modern-talents-projects.vercel.app";

  let forwarded: { url: string; init: RequestInit }[];
  let site: "up" | (() => Response | Promise<Response>);
  let output: string[];

  beforeEach(() => {
    Object.assign(process.env, PREVIEW);
    forwarded = [];
    site = "up";
    output = logged;
    mock.method(console, "log", (...a: unknown[]) => output.push(a.map(String).join(" ")));
    const safaricom = globalThis.fetch;
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("safaricom")) return safaricom(url, init);
      forwarded.push({ url, init: init! });
      if (site !== "up") return site();
      // The real route, reached the way Next.js would: whatever is in the address becomes its parameters.
      const [secret, paymentId] = new URL(url).pathname.replace("/api/mpesa/callback/", "").split("/");
      const request = new Request(url, init);
      return paymentId
        ? paymentCallback(request, { params: Promise.resolve({ secret, paymentId }) })
        : callback(request, { params: Promise.resolve({ secret }) });
    }) as typeof fetch;
  });
  afterEach(() => {
    mock.method(console, "log", () => {});
    for (const k of Object.keys(PREVIEW)) delete process.env[k];
  });

  const confirmation = (checkout = "co-1", receipt = nextReceipt()) =>
    JSON.stringify({
      Body: {
        stkCallback: {
          CheckoutRequestID: checkout,
          MerchantRequestID: checkout.replace("co", "mr"),
          ResultCode: 0,
          ResultDesc: "test",
          CallbackMetadata: { Item: [{ Name: "Amount", Value: 1000 }, { Name: "MpesaReceiptNumber", Value: receipt }, { Name: "PhoneNumber", Value: Number(PHONE) }] },
        },
      },
    });
  const toRelay = (address: string, body: BodyInit | null = confirmation(), env: Record<string, string> = worker, method = "POST") =>
    relay.fetch(new Request(address, { method, body: method === "GET" ? null : body }), env);

  test("a payment made on the Preview is confirmed through the relay and enrols the student", async () => {
    assert.deepEqual(mpesaConfigProblems(), []);
    const { status, body } = await pay();
    assert.equal(status, 200);
    const given = String(prompts[0].body.CallBackURL);
    assert.equal(given, `${RELAY}${PATH}/${body.transactionId}`);

    const sent = confirmation();
    const r = await toRelay(given, sent);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ResultCode: 0, ResultDesc: "Accepted" });
    await settledOnce();
    assert.equal(forwarded[0].url, `${SITE}/api/mpesa/callback/via-relay/${body.transactionId}`);
    assert.equal(new TextDecoder().decode(forwarded[0].init.body as ArrayBuffer), sent, "passed on unchanged");
    assert.equal(forwarded[0].init.redirect, "manual");

    await toRelay(given, sent); // Safaricom may send it again
    await settledOnce();
  });

  test("the payment is found by its address even when our request's answer was lost", async () => {
    pushFails = "no answer";
    await pay();
    await toRelay(String(prompts[0].body.CallBackURL), confirmation("co-never-seen"));
    await settledOnce();
  });

  test("no secret is in the forwarded address, the logs or the replies", async () => {
    await pay();
    const given = String(prompts[0].body.CallBackURL);
    const shown: unknown[] = [];
    const sites: (typeof site)[] = ["up", () => new Response("no", { status: 500 }), () => { throw new Error(given + worker.VERCEL_BYPASS_SECRET); }];
    for (const state of sites) {
      site = state;
      shown.push(await (await toRelay(given)).text());
    }
    shown.push(await (await toRelay(given, "x", { ...worker, VERCEL_BYPASS_SECRET: "" })).text());
    assert.equal(forwarded.length, 3);
    for (const text of [...forwarded.map((f) => f.url), ...output, ...shown.map(String)]) {
      for (const s of [STAGING_SECRET, worker.VERCEL_BYPASS_SECRET, SECRET]) assert.ok(!text.includes(s));
    }
    const headers = new Headers(forwarded[0].init.headers);
    assert.equal(headers.get("x-mpesa-callback-secret"), STAGING_SECRET);
    assert.equal(headers.get("x-vercel-protection-bypass"), worker.VERCEL_BYPASS_SECRET);
  });

  test("the relay passes on nothing but a confirmation sent to its private address", async () => {
    const id = "00000000-0000-4000-8000-000000000001";
    const refused = [
      `${RELAY}/`,
      `${RELAY}/api/mpesa/callback/${"0".repeat(64)}`,
      `${RELAY}/api/mpesa/callback/${"0".repeat(64)}/${id}`,
      `${RELAY}/api/mpesa/callback/via-relay/${id}`,
      `${RELAY}${PATH}/not-an-id`,
      `${RELAY}${PATH}/${id}/more`,
      `${RELAY}${PATH}/${id}?x=1`,
      `${RELAY}${PATH}/../../cron/sweep-stale-stk-payments`,
      `${RELAY}${PATH}0`,
    ];
    for (const address of refused) assert.equal((await toRelay(address)).status, 404, address);
    assert.equal((await toRelay(RELAY + PATH, null, worker, "GET")).status, 404);
    assert.equal((await toRelay(RELAY + PATH, "x".repeat(64 * 1024 + 1))).status, 413);
    for (const env of [{}, { ...worker, CALLBACK_PATH: "/" }, { ...worker, CALLBACK_PATH: "" }] as Record<string, string>[]) {
      assert.equal((await toRelay(RELAY + PATH, "x", env)).status, 500);
    }
    assert.deepEqual(forwarded, []);
    assert.equal((await toRelay(RELAY + PATH)).status, 200, "the shared address still works");
  });

  test("Safaricom is told it was delivered only when the site accepted it", async () => {
    await pay();
    const failures: (() => Response)[] = [
      () => new Response("<html>Log in to Vercel</html>", { status: 200 }),
      () => Response.json({ ok: true }),
      () => Response.json(null),
      () => new Response(null, { status: 302, headers: { location: "https://vercel.com/login" } }),
      () => Response.json({ ResultCode: 1 }, { status: 404 }),
      () => { throw new TypeError("connection lost"); },
    ];
    for (const failure of failures) {
      site = failure;
      assert.equal((await toRelay(RELAY + PATH)).status, 502);
    }
    assert.deepEqual(await enrolment(), ["pending_payment"]);
  });

  test("a site or sender that never finishes is given up on", async () => {
    const real = AbortSignal.timeout;
    AbortSignal.timeout = () => real.call(AbortSignal, 50);
    // Node doesn't stay awake for AbortSignal.timeout alone.
    const awake = setInterval(() => {}, 20);
    try {
      site = () => new Promise<Response>((_, fail) => forwarded[0].init.signal!.addEventListener("abort", () => fail(new Error("gave up"))));
      assert.equal((await toRelay(RELAY + PATH)).status, 502);
      const endless = new Request(RELAY + PATH, { method: "POST", body: new ReadableStream(), duplex: "half" } as RequestInit);
      assert.equal((await relay.fetch(endless, worker)).status, 502);
      assert.equal(forwarded.length, 1, "half a confirmation is never passed on");
    } finally {
      clearInterval(awake);
      AbortSignal.timeout = real;
    }
  });

  test("a Preview accepts only its own secret, and only as a header", async () => {
    const { body } = await pay();
    const send = (inAddress: string, header?: string) =>
      paymentCallback(new Request("http://x", { method: "POST", body: confirmation(), headers: header ? { "x-mpesa-callback-secret": header } : {} }), {
        params: Promise.resolve({ secret: inAddress, paymentId: body.transactionId! }),
      });
    for (const [inAddress, header] of [[STAGING_SECRET], [SECRET], ["via-relay"], ["via-relay", SECRET], ["via-relay", "wrong"], [STAGING_SECRET, "wrong"]]) {
      assert.equal((await send(inAddress, header)).status, 404);
    }
    delete process.env.MPESA_CALLBACK_SECRET_STAGING;
    for (const header of [undefined, "undefined", SECRET]) assert.equal((await send(SECRET, header)).status, 404);
    assert.deepEqual(await enrolment(), ["pending_payment"]);
  });

  test("the live site ignores the header and the Staging secret", async () => {
    const { body } = await pay();
    process.env.VERCEL_ENV = "production";
    const send = (secret: string, header: string) =>
      paymentCallback(new Request("http://x", { method: "POST", body: confirmation(), headers: { "x-mpesa-callback-secret": header } }), {
        params: Promise.resolve({ secret, paymentId: body.transactionId! }),
      });
    for (const header of [SECRET, STAGING_SECRET]) {
      assert.equal((await send("via-relay", header)).status, 404);
      assert.equal((await send(STAGING_SECRET, header)).status, 404);
    }
    assert.equal((await send(SECRET, "wrong")).status, 200);
    await settledOnce();
  });

  test("a Preview sends no prompt unless its confirmations would come back through the relay", async () => {
    const wrong: Record<string, string>[] = [
      { MPESA_CALLBACK_SECRET_STAGING: "" },
      { MPESA_CALLBACK_SECRET_STAGING: SECRET },
      { MPESA_CALLBACK_URL: SITE + PATH },
      { MPESA_CALLBACK_URL: `https://www.moderntalenthub.online${PATH}` },
      { MPESA_CALLBACK_URL: `${RELAY}/api/mpesa/callback/${SECRET}` },
      { MPESA_CALLBACK_URL: `${RELAY}${PATH}?x-vercel-protection-bypass=bypass-value-6` },
    ];
    for (const change of wrong) {
      Object.assign(process.env, PREVIEW, change);
      assert.equal((await pay()).status, 503);
      assert.ok(!JSON.stringify(checkMpesaConfig()).includes(STAGING_SECRET));
    }
    assert.deepEqual([prompts, await payments()], [[], []]);
  });
});

test("the migration can be run twice, changes no existing record, and works on a database without 0022, like Production", async () => {
  const old = await createTestDb({ include: (file) => file < "0032" && !file.startsWith("0022") });
  await seedWorld(old);
  const snapshot = async () => {
    const tables = ["profiles", "subscriptions", "wallet_ledger", "platform_wallet", "teacher_profiles", "mpesa_callbacks", "withdrawal_requests", "activities"];
    return Promise.all(tables.map(async (t) => [t, (await old.query(`select to_jsonb(x) as r from ${t} x order by to_jsonb(x)::text`)).rows]));
  };
  const before = await snapshot();
  const sql = readMigration("0032_payment_review_and_recovery.sql");
  await old.exec(sql);
  await old.exec(sql);
  assert.deepEqual(await snapshot(), before);
  db = old;
  await old.query("update activities set price = 1000, billing = 'month' where id = $1", [PRICED]);
  await old.query("insert into platform_settings (key, value) values ('payments_enabled', 'true') on conflict (key) do update set value = 'true'");
  assert.equal((await pay()).status, 200);
  await report("co-1", 1037);
  await report("co-1", 0);
  assert.equal((await decide()).ok, true);
  await settledOnce();
});
