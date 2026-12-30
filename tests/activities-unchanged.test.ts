// Activities and lessons must behave exactly as they did before Hubs & Communities. This runs the app's own payment,
// enrolment, live-class, messaging, sharing and account-closing code on the real database rules, writes down every answer
// and every row it leaves behind, and compares that with fixtures/activities-before-hubs.json, which the SAME file recorded
// on the release before (e8e5457). To record again on that release: RECORD=1. Only Safaricom and storage are simulated.

import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { as, createTestDb } from "./helpers/db";
import { fakeAdmin, fakeUserClient } from "./helpers/fake-admin";
import { attemptOn, nextReceipt } from "./helpers/payments";
import { ID, seedWorld } from "./helpers/seed";

const FIXTURE = "tests/fixtures/activities-before-hubs.json";
const PAID_LESSON = "eeeeeeee-0000-4000-8000-0000000000aa";
const FREE = ID.A2;
const PHONE = "254700000000";
const LIVE = { activity: "eeeeeeee-0000-4000-8000-0000000000b1", lesson: "eeeeeeee-0000-4000-8000-0000000000b2" };
const SECRET = "test-callback-secret";
const RECORD = process.env.RECORD === "1";
const expected: Record<string, unknown> = existsSync(FIXTURE) ? JSON.parse(readFileSync(FIXTURE, "utf8")) : {};
const recorded: Record<string, unknown> = {};

/** The same answer as before, once ids and times that differ on every run are given steady names. */
function same(name: string, value: unknown) {
  const names = new Map<string, string>();
  const steady = JSON.parse(JSON.stringify(value), (_, v) => typeof v !== "string" ? v : v
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, (id) =>
      /-0000-4000-8000-/.test(id) ? id : (names.get(id) ?? (names.set(id, `id${names.size + 1}`), names.get(id)!)))
    .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, (t) => {
      const days = Math.round((Date.parse(t) - Date.now()) / 86_400_000);
      return Math.abs(days) > 400 ? t : `day ${days}`;
    }));
  recorded[name] = steady;
  if (!RECORD) assert.deepEqual(steady, expected[name], name);
}

let db: PGlite;
let visitor: string | null = null;
let prompts = 0;
let removed: string[] = [];
const realFetch = globalThis.fetch;
let stkPush: (r: Request) => Promise<Response>;
let callback: (r: Request, c: { params: Promise<{ secret: string }> }) => Promise<Response>;
let enrolFree: (id: string) => Promise<unknown>;
let live: typeof import("../lib/live/actions");
let listEnrolledStudents: typeof import("../lib/messages/queries").listEnrolledStudents;
let getActiveEnrolments: typeof import("../lib/active-enrolments").getActiveEnrolments;
let share: typeof import("../lib/share/rules");
let deleteMyAccount: (c: string) => Promise<unknown>;

const rows = async (sql: string) => (await db.query<Record<string, unknown>>(sql)).rows;
/** A coach's own list of enrolments, with the activity's title beside each. */
const enrolmentReader = () => ({
  select() { return this; }, eq() { return this; },
  returns: async () => ({
    data: (await as(db, { id: visitor! }, () => db.query(`select s.student_id, s.lesson_id, s.activity_id, s.current_period_end,
      (select jsonb_build_object('title', a.title) from activities a where a.id = s.activity_id) as activities
      from subscriptions s where s.teacher_id = $1 and s.status = 'active' order by s.student_id, s.lesson_id nulls first`, [visitor]))).rows
      .map((r) => JSON.parse(JSON.stringify(r))),
  }),
});

before(async () => {
  Object.assign(process.env, {
    MPESA_ENV: "sandbox", MPESA_CONSUMER_KEY: "test", MPESA_CONSUMER_SECRET: "test", MPESA_SHORTCODE: "174379", MPESA_PASSKEY: "test",
    MPESA_CALLBACK_SECRET: SECRET, MPESA_CALLBACK_URL: `https://example.invalid/api/mpesa/callback/${SECRET}`,
  });
  mock.method(console, "error", () => {});
  const stop = () => { throw new Error("left the page"); };
  const nothing = async () => {};
  const admin = () => {
    const base = fakeAdmin(db);
    return Object.assign(base, {
      rpc: async (fn: string, args: Record<string, unknown>) => fn === "messaging_teacher_startable_students"
        ? { data: (await db.query<{ r: string }>("select messaging_teacher_startable_students($1) r", [args.p_teacher])).rows.map((r) => r.r), error: null }
        : Object.getPrototypeOf(base) && fakeAdmin(db).rpc(fn as never, args as never),
      storage: { from: (b: string) => ({ remove: async (p: string[]) => (removed.push(...p.map((x) => `${b}:${x}`)), { error: null }), list: async () => ({ data: [], error: null }) }) },
      auth: { admin: { updateUserById: async () => ({ error: null }), deleteUser: async (id: string) => (await db.query("delete from auth.users where id = $1", [id]), { error: null }) } },
    });
  };
  const user = () => {
    const client = fakeUserClient(db, visitor);
    return { ...client, from: (t: string) => (t === "subscriptions" && coachView ? enrolmentReader() : client.from(t)) };
  };
  mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
  mock.module("next/navigation", { namedExports: { redirect: stop, notFound: stop } });
  mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => user() } });
  mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: admin } });
  mock.module("@/lib/live/daily", { namedExports: { isLiveConfigured: () => true, createMeetingToken: async () => "token", createRoom: nothing, deleteRoom: nothing, roomUrl: () => "https://room" } });
  mock.module("@/lib/messages/service", { namedExports: { removeUserMessaging: nothing } });
  mock.module("@/lib/avatars/service", { namedExports: { removeUserAvatars: nothing } });
  ({ POST: stkPush } = await import("../app/api/mpesa/stkpush/route"));
  ({ POST: callback } = (await import("../app/api/mpesa/callback/[secret]/route")) as unknown as { POST: typeof callback });
  enrolFree = (await import("../app/student/marketplace/[activityId]/actions")).enrolFree;
  live = await import("../lib/live/actions");
  ({ listEnrolledStudents } = await import("../lib/messages/queries"));
  ({ getActiveEnrolments } = await import("../lib/active-enrolments"));
  share = await import("../lib/share/rules");
  ({ deleteMyAccount } = (await import("../app/account/actions")) as unknown as { deleteMyAccount: typeof deleteMyAccount });
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const reply = (body: unknown) => new Response(JSON.stringify(body));
    if (String(input).includes("/oauth/")) return reply({ access_token: "test" });
    if (String(input).includes("/stkpushquery/")) return reply({ ResponseCode: "0", ResultCode: "1032", ResultDesc: "cancelled" });
    const { Amount, PhoneNumber, AccountReference, TransactionDesc } = JSON.parse(String(init?.body));
    sent.push({ Amount, PhoneNumber, AccountReference, TransactionDesc });
    return reply({ ResponseCode: "0", CheckoutRequestID: `co-${++prompts}`, MerchantRequestID: `mr-${prompts}` });
  }) as typeof fetch;

  db = await createTestDb();
  await seedWorld(db);
  await db.exec(`
    insert into platform_settings (key, value) values ('payments_enabled', 'true') on conflict (key) do update set value = 'true';
    update activities set price = 1000, billing = 'month' where id = '${ID.A1}';
    insert into lessons (id, subject_id, teacher_id, title, status, price, billing) values ('${PAID_LESSON}', '${ID.SUBJECT}', '${ID.T2}', 'Paid lesson', 'published', 500, 'term');
    insert into live_sessions (id, kind, lesson_id, activity_id, teacher_id, scheduled_at, duration_minutes) values
      ('${LIVE.activity}', 'activity', null, '${ID.A1}', '${ID.T2}', now(), 60), ('${LIVE.lesson}', 'lesson', '${PAID_LESSON}', null, '${ID.T2}', now(), 60);`);
});
after(() => {
  globalThis.fetch = realFetch;
  if (RECORD) writeFileSync(FIXTURE, JSON.stringify(recorded, null, 1) + "\n");
});

let coachView = false;
let sent: unknown[] = [];
async function pay(who: string | null, body: unknown) {
  visitor = who;
  const r = await stkPush(new Request("http://x", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
  return [r.status, await r.json()];
}
async function answer(checkout: number, resultCode: number, amount: number) {
  const Item = [{ Name: "Amount", Value: amount }, { Name: "MpesaReceiptNumber", Value: nextReceipt() }, { Name: "PhoneNumber", Value: Number(PHONE) }];
  const stkCallback = { CheckoutRequestID: `co-${checkout}`, MerchantRequestID: `mr-${checkout}`, ResultCode: resultCode, ResultDesc: "test", ...(resultCode === 0 && { CallbackMetadata: { Item } }) };
  await callback(new Request("http://x", { method: "POST", body: JSON.stringify({ Body: { stkCallback } }) }), { params: Promise.resolve({ secret: SECRET }) });
}
const money = async () => ({
  enrolments: await rows("select student_id, activity_id, lesson_id, teacher_id, status, current_period_end from subscriptions order by student_id, activity_id nulls last"),
  payments: await rows("select student_id, teacher_id, amount, expected_amount, status, phone, provider, teacher_share, platform_share, result_code, confirmed_via, callback_amount from payment_transactions order by created_at"),
  wallets: await rows("select profile_id, wallet_balance from teacher_profiles order by 1"),
  platform: await rows("select balance from platform_wallet"),
  ledger: await rows("select entry_type, amount from wallet_ledger order by 1, 2"),
});

test("asking to pay: every refusal", async () => {
  const phoneNumber = PHONE;
  const answers: unknown[] = [];
  for (const [who, body] of [
    [null, { activityId: ID.A1, phoneNumber }], [ID.S3, { activityId: ID.A1, phoneNumber }], [ID.S7, "not json"], [ID.S7, {}], [ID.S7, { phoneNumber }],
    [ID.S7, { activityId: ID.A1 }], [ID.S7, { activityId: ID.A1, lessonId: PAID_LESSON, phoneNumber }], [ID.S7, { activityId: ID.A1, phoneNumber: "12" }],
    [ID.S7, { activityId: ID.T1, phoneNumber }], [ID.S7, { lessonId: ID.T1, phoneNumber }], [ID.S7, { activityId: ID.A3, phoneNumber }], [ID.S7, { lessonId: ID.L2, phoneNumber }],
    [ID.S7, { activityId: FREE, phoneNumber }], [ID.S7, { lessonId: ID.L1, phoneNumber }], [ID.S1, { activityId: ID.A1, phoneNumber }],
  ] as [string | null, unknown][]) answers.push([body, ...(await pay(who, body))]);
  await db.exec("update platform_settings set value = 'false' where key = 'payments_enabled'");
  answers.push(["payments off", ...(await pay(ID.S7, { activityId: ID.A1, phoneNumber }))]);
  await db.exec("update platform_settings set value = 'true' where key = 'payments_enabled'");
  same("refusals", answers);
  same("nothing written by refusals", await money());
});

test("paying for an activity and a lesson, failing, trying again and renewing", async () => {
  sent = [];
  same("activity asked", await pay(ID.S7, { activityId: ID.A1, phoneNumber: "0700000000" }));
  same("activity asked twice", await pay(ID.S7, { activityId: ID.A1, phoneNumber: PHONE }));
  same("while waiting", await money());
  await answer(prompts, 1032, 0);
  same("after a cancelled prompt", await money());
  same("activity again", await pay(ID.S7, { activityId: ID.A1, phoneNumber: PHONE }));
  await answer(prompts, 0, 1000);
  same("activity paid", await money());
  same("already enrolled", await pay(ID.S7, { activityId: ID.A1, phoneNumber: PHONE }));
  same("lesson asked", await pay(ID.S7, { lessonId: PAID_LESSON, phoneNumber: PHONE }));
  await answer(prompts, 0, 500);
  same("lesson paid", await money());
  await db.exec(`set session_replication_role = replica; update subscriptions set current_period_end = now() - interval '1 day' where student_id = '${ID.S7}'; reset session_replication_role;`);
  same("renewal asked", await pay(ID.S7, { activityId: ID.A1, phoneNumber: PHONE }));
  await answer(prompts, 0, 1000);
  same("renewed", await money());
  same("wrong amount asked", await pay(ID.S5, { activityId: ID.A1, phoneNumber: PHONE }));
  await answer(prompts, 0, 10);
  same("wrong amount", await money());
  same("for administrators to check", (await rows("select reason, amount, received_amount, student_name, coach_name, activity_title from payment_attention_items()")));
  same("sent to Safaricom", sent);
});

test("joining a free activity, and nobody giving themselves a paid one", async () => {
  visitor = ID.S2;
  same("free activity joined", [await enrolFree(FREE), await enrolFree(ID.A1), await enrolFree(ID.A3)]);
  const attempt = attemptOn(db);
  const tries: unknown[] = [];
  for (const [actor, activity, lesson, teacher, status] of [
    ["service", ID.A1, null, ID.T2, "active"], ["service", null, PAID_LESSON, ID.T2, "active"], ["service", ID.A1, PAID_LESSON, ID.T2, "pending_payment"],
    ["service", null, null, ID.T2, "pending_payment"], [{ id: ID.S2 }, ID.A1, null, ID.T2, "active"], [{ id: ID.S2 }, ID.A1, null, ID.T1, "pending_payment"],
    [{ id: ID.S7 }, FREE, null, ID.T4, "active"], [{ id: ID.S2 }, ID.A1, null, ID.T2, "pending_payment"], [{ id: ID.S2 }, null, PAID_LESSON, ID.T2, "pending_payment"],
    [{ id: ID.S2 }, ID.A1, null, ID.T2, "pending_payment"],
  ] as const) {
    const student = actor === "service" ? ID.S2 : actor.id;
    const r = await attempt(actor, "insert into subscriptions (student_id, activity_id, lesson_id, teacher_id, status) values ($1, $2, $3, $4, $5)", [student, activity, lesson, teacher, status]);
    tries.push([activity, lesson, status, r.ok || (r as { error: string }).error]);
  }
  for (const sql of ["status = 'active'", `activity_id = '${ID.A2}'`, "current_period_end = now() + interval '9 days'"]) {
    const r = await attempt("service", `update subscriptions set ${sql} where student_id = '${ID.S2}' and activity_id = '${ID.A1}'`);
    tries.push([sql, r.ok || (r as { error: string }).error]);
  }
  same("direct tries", tries);
  same("after direct tries", (await money()).enrolments);
});

test("the rules on live classes and video copies accept and refuse the same rows", async () => {
  const attempt = attemptOn(db);
  const out: unknown[] = [];
  for (const kind of ["lesson", "activity", "other", null]) for (const lesson of [ID.L1, null]) for (const activity of [ID.A2, null]) {
    const r = await attempt("service", "insert into live_sessions (kind, lesson_id, activity_id, teacher_id, scheduled_at, duration_minutes) values ($1, $2, $3, $4, now(), 60) returning status", [kind, lesson, activity, ID.T1]);
    out.push([kind, !!lesson, !!activity, r.ok]);
    await db.exec(`delete from live_sessions where id not in ('${LIVE.activity}', '${LIVE.lesson}')`);
  }
  for (const bucket of ["lesson-materials", "activity-materials", "avatars", null]) {
    out.push([bucket, (await attempt("service", "insert into video_streams (bucket, storage_path) values ($1, 'x')", [bucket])).ok]);
  }
  same("accepted rows", out);
});

test("live classes: who can start, join and end them", async () => {
  const out: unknown[] = [];
  for (const [who, act, id] of [
    [ID.S7, "joinLiveSession", LIVE.activity], [ID.T1, "startLiveSession", LIVE.activity], [ID.S7, "startLiveSession", LIVE.activity], [ID.T2, "startLiveSession", LIVE.activity], [ID.T2, "startLiveSession", LIVE.lesson],
    [ID.S7, "joinLiveSession", LIVE.activity], [ID.S5, "joinLiveSession", LIVE.activity], [ID.S3, "joinLiveSession", LIVE.activity], [ID.S7, "joinLiveSession", LIVE.lesson], [ID.S1, "joinLiveSession", LIVE.lesson],
    [ID.T2, "joinLiveSession", LIVE.activity], [ID.ADMIN, "joinLiveSession", LIVE.activity], [ID.S7, "joinLiveSession", ID.T1], [ID.T1, "endLiveSession", LIVE.activity], [ID.T2, "endLiveSession", LIVE.activity], [ID.S7, "joinLiveSession", LIVE.activity],
  ] as const) {
    visitor = who;
    out.push([who, act, id, await live[act](id)]);
  }
  same("live classes", out);
  same("live rows", await rows("select kind, status, lesson_id, activity_id, room_name from live_sessions order by id"));
  const readable: unknown[] = [];
  for (const id of [ID.S1, ID.S5, ID.S7, ID.T1, ID.T2]) readable.push([id, (await as(db, { id }, () => db.query("select kind from live_sessions order by 1"))).rows]);
  same("who can read them", readable);
});

test("dashboards, the coach's list of students, messages, progress and the directory", async () => {
  const lists: unknown[] = [];
  for (const id of [ID.S1, ID.S2, ID.S5, ID.S7]) lists.push([id, await getActiveEnrolments(fakeUserClient(db, id) as never, id)]);
  same("active enrolments", lists);
  coachView = true;
  const coaches: unknown[] = [];
  for (const id of [ID.T1, ID.T2, ID.T4]) {
    visitor = id;
    coaches.push([id, await listEnrolledStudents(id)]);
  }
  coachView = false;
  same("students a coach may write to", coaches);
  const pairs = await rows(`select s.id student, t.id coach, messaging_relationship(s.id, t.id) talk, messaging_active_subscription(s.id, t.id) enrolled, messaging_active_subscription(s.id, t.id, '${ID.A1}') football
    from profiles s, profiles t where s.role = 'student' and t.role = 'teacher' order by 1, 2`);
  assert.ok(pairs.some((p) => p.talk) && pairs.some((p) => !p.talk));
  same("private messages", pairs);
  same("progress", await rows(`select t.id, r.* from profiles t, lateral progress_roster(t.id) r where t.role = 'teacher' order by 1, 2, 5`));
});

test("shared links", () => {
  const id = ID.A1;
  same("shared links", [
    [share.coachPath(id), share.activityPath(id), share.lessonPath(id)],
    [`/coach/${id}`, `/activity/${id}`, `/lesson/${id.toUpperCase()}`, `/activity/${id}/x`, `//evil.example/activity/${id}`, `/student`, `https://x/activity/${id}`, null, 5].map(share.sharedPath),
  ]);
});

test("closing accounts, with and without payments", async () => {
  const everything = async () => ({
    ...(await money()),
    profiles: await rows("select id, full_name, role from profiles order by id"),
    activities: await rows("select id, teacher_id, title, status, price from activities order by id"),
    lessons: await rows("select id, teacher_id, title, status, price from lessons order by id"),
    live: await rows("select id, kind, status from live_sessions order by id"),
    age: await rows("select profile_id, guardian_email from age_records order by 1"),
  });
  await db.exec("update teacher_profiles set wallet_balance = 0");
  for (const [name, id] of [["a student who joined free", ID.S2], ["a student who paid", ID.S7], ["a coach nobody paid", ID.T4], ["a coach with payments", ID.T2]] as const) {
    visitor = id;
    removed = [];
    same(`closed: ${name}`, [await deleteMyAccount("DELETE"), removed, await everything()]);
  }
});
