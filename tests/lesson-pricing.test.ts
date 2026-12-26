// Lessons with a price (0036): choosing it, who can open the lesson, paying for it, and the coach's wallet. The app's
// real actions, payment routes and queries run against the real database rules. Only Safaricom is simulated.

import { after, before, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { priceLabel } from "../lib/constants";
import { checkActivityEdit, checkLessonEdit, checkLessonPricing } from "../lib/listing-edit";
import { as, createTestDb, readMigration, type Actor } from "./helpers/db";
import { fakeAdmin, fakeUserClient } from "./helpers/fake-admin";
import { attemptOn, nextReceipt, resetPayments, wallets } from "./helpers/payments";
import { ID, seedWorld } from "./helpers/seed";

const PAID = "eeeeeeee-0000-4000-8000-0000000000aa"; // T1's published lesson, KSh 500
const LIVE = "eeeeeeee-0000-4000-8000-0000000000bb"; // its live class
const PHONE = "254700000000";
const ENV = {
  MPESA_ENV: "sandbox", MPESA_CONSUMER_KEY: "test", MPESA_CONSUMER_SECRET: "test", MPESA_SHORTCODE: "174379", MPESA_PASSKEY: "test",
  MPESA_CALLBACK_SECRET: "test-callback-secret", MPESA_CALLBACK_URL: "https://example.invalid/api/mpesa/callback/test-callback-secret",
};
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

describe("choosing a price", () => {
  test("billing and a whole price are both required, unless the lesson is free", () => {
    for (const bad of [{}, { price: "500" }, { billing: "month" }, { billing: "month", price: "" }, { billing: "month", price: "0" }, { billing: "month", price: "-5" },
      { billing: "month", price: "99.50" }, { billing: "month", price: "250001" }, { billing: "month", price: "abc" }, { billing: "week", price: "500" }, { billing: "day", price: "500" }, { billing: "yearly", price: "500" }]) {
      assert.ok(!checkLessonPricing(form(bad as Record<string, string>)).ok, JSON.stringify(bad));
    }
    for (const billing of ["lesson", "month", "term", "one-time"]) {
      assert.deepEqual(checkLessonPricing(form({ billing, price: "500" })), { ok: true, values: { billing, price: 500 } });
    }
    assert.deepEqual(checkLessonPricing(form({ billing: "free", price: "900" })), { ok: true, values: { billing: "free", price: 0 } });
  });

  test("an edit without the billing box leaves the price alone; activities keep their own choices", () => {
    const old = checkLessonEdit(form({ subjectId: ID.SUBJECT, title: "Fractions" }));
    assert.ok(old.ok && !("price" in old.values) && !("billing" in old.values));
    assert.ok(checkActivityEdit(form({ title: "Karate", billing: "week", price: "300" })).ok);
    assert.ok(!checkActivityEdit(form({ title: "Karate", billing: "term", price: "300" })).ok);
  });

  test("the price reads clearly", () => {
    assert.deepEqual(
      [priceLabel(500, "lesson"), priceLabel(1500, "month"), priceLabel(4000, "term"), priceLabel(900, "one-time"), priceLabel(0, "free")],
      ["KSh 500/lesson", "KSh 1,500/month", "KSh 4,000/term", "KSh 900 one-time", "Free"],
    );
  });
});

let db: PGlite;
let visitor: string | null = null;
let prompts: string[] = [];
let removedFiles: string[] = [];
const realFetch = globalThis.fetch;

type Reply = { error?: string; transactionId?: string };
let stkPush: (r: Request) => Promise<Response>;
let callback: (r: Request, c: { params: Promise<{ secret: string }> }) => Promise<Response>;
let createLesson: (f: FormData) => Promise<{ error?: string; lessonId?: string }>;
let updateLesson: (id: string, f: FormData) => Promise<{ error?: string }>;
let joinLiveSession: (id: string) => Promise<{ ok: boolean; message?: string; url?: string }>;
let deleteMyAccount: (c: string) => Promise<{ ok: boolean; message?: string }>;
let lessons: typeof import("../lib/lessons");

const admin = () =>
  Object.assign(fakeAdmin(db), {
    storage: { from: () => ({ remove: async (paths: string[]) => (removedFiles.push(...paths), { error: null }) }) },
    auth: { admin: { updateUserById: async () => ({ error: null }), deleteUser: async (id: string) => (await db.query("delete from auth.users where id = $1", [id]), { error: null }) } },
  });

before(async () => {
  Object.assign(process.env, ENV);
  mock.method(console, "error", () => {});
  const stop = () => {
    throw new Error("left the page");
  };
  const nothing = async () => {};
  mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
  mock.module("next/navigation", { namedExports: { redirect: stop, notFound: stop } });
  mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fakeUserClient(db, visitor) } });
  mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => admin() } });
  mock.module("@/lib/auth", { namedExports: { getSessionProfile: async () => null } });
  mock.module("@/lib/live/daily", { namedExports: { isLiveConfigured: () => true, createMeetingToken: async () => "token", createRoom: nothing, deleteRoom: nothing, roomUrl: () => "https://room" } });
  mock.module("@/lib/messages/service", { namedExports: { removeUserMessaging: nothing } });
  mock.module("@/lib/avatars/service", { namedExports: { removeUserAvatars: nothing } });
  mock.module("@/lib/progress/service", { namedExports: { removeUserProgress: nothing } });
  ({ POST: stkPush } = await import("../app/api/mpesa/stkpush/route"));
  ({ POST: callback } = (await import("../app/api/mpesa/callback/[secret]/route")) as unknown as { POST: typeof callback });
  ({ createLesson } = await import("../app/teacher/lessons/new/actions"));
  ({ updateLesson } = await import("../app/teacher/lessons/[lessonId]/actions"));
  ({ joinLiveSession } = await import("../lib/live/actions"));
  ({ deleteMyAccount } = await import("../app/account/actions"));
  lessons = await import("../lib/lessons");

  globalThis.fetch = (async (input: unknown) => {
    const reply = (body: unknown) => new Response(JSON.stringify(body));
    if (String(input).includes("/oauth/")) return reply({ access_token: "test" });
    prompts.push(`co-${prompts.length + 1}`);
    return reply({ ResponseCode: "0", CheckoutRequestID: prompts.at(-1), MerchantRequestID: `mr-${prompts.length}` });
  }) as typeof fetch;
  db = await createTestDb();
  await seedWorld(db);
  await db.query("insert into platform_settings (key, value) values ('payments_enabled', 'true') on conflict (key) do update set value = 'true'");
});
after(() => {
  globalThis.fetch = realFetch;
});

beforeEach(async () => {
  prompts = [];
  removedFiles = [];
  await resetPayments(db);
  await db.exec(`
    set session_replication_role = replica;
    delete from subscriptions where lesson_id is not null;
    delete from live_sessions; delete from assignments; delete from lesson_materials; delete from storage.objects;
    delete from lessons where id = '${PAID}';
    reset session_replication_role;
    insert into lessons (id, subject_id, teacher_id, title, description, video_url, status, price, billing)
      values ('${PAID}', '${ID.SUBJECT}', '${ID.T1}', 'Paid lesson', 'About it', 'https://youtu.be/secret', 'published', 500, 'month');
    insert into lesson_materials (lesson_id, file_name, storage_path) values ('${PAID}', 'paid.pdf', '${PAID}/paid.pdf'), ('${ID.L1}', 'free.pdf', '${ID.L1}/free.pdf');
    insert into storage.objects (bucket_id, name) values ('lesson-materials', '${PAID}/paid.pdf'), ('lesson-materials', '${ID.L1}/free.pdf');
    insert into assignments (lesson_id, title) values ('${PAID}', 'Paid homework'), ('${ID.L1}', 'Free homework');
    insert into live_sessions (id, kind, lesson_id, teacher_id, scheduled_at, duration_minutes, status, room_name, started_at)
      values ('${LIVE}', 'lesson', '${PAID}', '${ID.T1}', now(), 60, 'live', 'room', now());`);
});

const count = async (actor: Actor, sql: string) => as(db, actor, async () => (await db.query(sql)).rows.length);
/** How much of the paid lesson this person's own login can read: the lesson, file names, files, homework, live class. */
const opens = async (actor: Actor) => [
  await count(actor, `select id from lessons where id = '${PAID}'`),
  await count(actor, `select id from lesson_materials where lesson_id = '${PAID}'`),
  await count(actor, `select name from storage.objects where name like '${PAID}/%'`),
  await count(actor, `select id from assignments where lesson_id = '${PAID}'`),
  await count(actor, `select id from live_sessions where lesson_id = '${PAID}'`),
];
const ALL = [1, 1, 1, 1, 1];
const NONE = [0, 0, 0, 0, 0];

async function pay(body: Record<string, unknown> = { lessonId: PAID }) {
  const r = await stkPush(new Request("http://x", { method: "POST", body: JSON.stringify({ phoneNumber: PHONE, ...body }) }));
  return { status: r.status, body: (await r.json()) as Reply };
}
async function report(checkout: string, resultCode = 0, amount = 500) {
  const Item = [{ Name: "Amount", Value: amount }, { Name: "MpesaReceiptNumber", Value: nextReceipt() }, { Name: "PhoneNumber", Value: Number(PHONE) }];
  const stkCallback = { CheckoutRequestID: checkout, MerchantRequestID: checkout.replace("co", "mr"), ResultCode: resultCode, ResultDesc: "test", ...(resultCode === 0 && { CallbackMetadata: { Item } }) };
  await callback(new Request("http://x", { method: "POST", body: JSON.stringify({ Body: { stkCallback } }) }), { params: Promise.resolve({ secret: ENV.MPESA_CALLBACK_SECRET }) });
}
const enrolment = async (student: string = ID.S7) =>
  (await db.query<{ id: string; status: string; current_period_end: Date | null; teacher_id: string }>("select * from subscriptions where student_id = $1 and lesson_id = $2", [student, PAID])).rows[0];
async function payInFull(student: string = ID.S7) {
  visitor = student;
  assert.equal((await pay()).status, 200);
  await report(prompts.at(-1)!);
  assert.equal((await enrolment(student)).status, "active");
}

describe("a coach's forms", () => {
  const fields = { subjectId: ID.SUBJECT, title: "New lesson", description: "Notes", videoUrl: "https://youtu.be/x" };
  const saved = async (id: string) =>
    (await db.query<Record<string, unknown>>("select title, description, video_url, status, price::float as price, billing from lessons where id = $1", [id])).rows[0];

  test("a lesson is saved with its billing and price, and everything else as before", async () => {
    visitor = ID.T1;
    for (const [billing, price, expected] of [["lesson", "500", 500], ["month", "1500", 1500], ["term", "4000", 4000], ["one-time", "900", 900], ["free", "", 0]] as const) {
      const r = await createLesson(form({ ...fields, billing, price }));
      assert.deepEqual(await saved(r.lessonId!), { title: "New lesson", description: "Notes", video_url: "https://youtu.be/x", status: "draft", price: expected, billing });
    }
  });

  test("without billing or a price nothing is created", async () => {
    visitor = ID.T1;
    const before = await count("service", "select id from lessons");
    for (const extra of [{}, { billing: "month" }, { billing: "", price: "500" }] as Record<string, string>[]) assert.ok((await createLesson(form({ ...fields, ...extra }))).error);
    assert.equal(await count("service", "select id from lessons"), before);
  });

  test("the price can be changed later, only by its own coach", async () => {
    visitor = ID.T1;
    assert.deepEqual(await updateLesson(PAID, form({ ...fields, billing: "term", price: "4000" })), {});
    assert.deepEqual([(await saved(PAID)).price, (await saved(PAID)).billing, (await saved(PAID)).status], [4000, "term", "published"]);
    visitor = ID.T2;
    await assert.rejects(updateLesson(PAID, form({ ...fields, billing: "free" })));
    assert.equal((await saved(PAID)).price, 4000);
  });

  test("the database itself refuses a price that makes no sense", async () => {
    for (const [price, billing] of [[500, "free"], [0, "month"], [99.5, "month"], [-1, "month"], [250001, "month"], [500, "week"]]) {
      await assert.rejects(db.query("update lessons set price = $1, billing = $2 where id = $3", [price, billing, PAID]), /violates check/, `${price} ${billing}`);
    }
  });
});

describe("who can open a priced lesson", () => {
  test("before paying: nobody but its coach and an admin, not even a guess at the video link", async () => {
    for (const s of [ID.S7, ID.S1, ID.S3, ID.T2]) assert.deepEqual(await opens({ id: s }), NONE);
    assert.deepEqual(await opens("anon"), NONE);
    assert.deepEqual(await opens({ id: ID.T1 }), ALL);
    assert.deepEqual((await opens({ id: ID.ADMIN })).slice(0, 1), [1]);
  });

  test("free lessons stay open to every student, exactly as before", async () => {
    for (const s of [ID.S7, ID.S1, ID.S2]) {
      assert.equal(await count({ id: s }, `select id from lessons where id = '${ID.L1}'`), 1);
      assert.equal(await count({ id: s }, `select id from storage.objects where name = '${ID.L1}/free.pdf'`), 1);
      assert.equal(await count({ id: s }, `select id from assignments where lesson_id = '${ID.L1}'`), 1);
    }
  });

  test("lists and the locked page show the title, price and billing, never the video link", async () => {
    const [l] = await lessons.getPublishedLessons({ lessonId: PAID });
    assert.deepEqual(l, { id: PAID, title: "Paid lesson", description: "About it", price: 500, billing: "month", hasVideo: true, subject: { id: ID.SUBJECT, name: "Mathematics", order: l.subject.order } });
    assert.ok((await lessons.getPublishedLessons({ teacherId: ID.T1 })).some((x) => x.id === PAID));
    assert.deepEqual(await lessons.getPublishedLessons({ lessonId: ID.L2 }), [], "a draft");
    assert.deepEqual((await lessons.getLessonPrices([PAID])).get(PAID), { title: "Paid lesson", price: 500, billing: "month" });
  });

  test("after paying: that student only, until the paid time ends or the lesson is unpublished", async () => {
    await payInFull();
    assert.deepEqual(await opens({ id: ID.S7 }), ALL);
    assert.deepEqual(await opens({ id: ID.S1 }), NONE);
    await db.query("update lessons set status = 'draft' where id = $1", [PAID]);
    assert.deepEqual(await opens({ id: ID.S7 }), NONE);
    await db.query("update lessons set status = 'published' where id = $1", [PAID]);
    await db.query("update subscriptions set current_period_end = now() - interval '1 minute' where lesson_id = $1", [PAID]);
    assert.deepEqual(await opens({ id: ID.S7 }), NONE);
  });

  test("the live class: only students who have paid may join", async () => {
    visitor = ID.S7;
    assert.match((await joinLiveSession(LIVE)).message!, /Pay for this lesson/);
    await payInFull();
    assert.equal((await joinLiveSession(LIVE)).ok, true);
    await db.query("update subscriptions set current_period_end = now() - interval '1 minute' where lesson_id = $1", [PAID]);
    assert.match((await joinLiveSession(LIVE)).message!, /Pay for this lesson/);
  });

  test("nobody gets in without a payment: not the student, not even the server", async () => {
    const attempt = attemptOn(db);
    const add = "insert into subscriptions (student_id, lesson_id, teacher_id, status) values ($1, $2, $3, $4) returning id";
    assert.ok(!(await attempt({ id: ID.S7 }, add, [ID.S7, PAID, ID.T1, "active"])).ok);
    const server = await attempt("service", add, [ID.S7, PAID, ID.T1, "active"]);
    assert.ok(!server.ok && /This lesson must be paid for/.test(server.error));
    const waiting = await attempt({ id: ID.S7 }, add, [ID.S7, PAID, ID.T1, "pending_payment"]);
    assert.ok(waiting.ok);
    assert.ok(!(await attempt("service", "update subscriptions set status = 'active' where lesson_id = $1", [PAID])).ok);
    const free = await attempt("service", add, [ID.S1, ID.L1, ID.T1, "active"]);
    assert.ok(free.ok);
    const moved = await attempt("service", "update subscriptions set lesson_id = $1 where lesson_id = $2", [PAID, ID.L1]);
    assert.ok(!moved.ok && /cannot be moved/.test(moved.error));
    assert.deepEqual(await opens({ id: ID.S7 }), NONE);
  });

  test("an enrolment is for one activity or one lesson, never both or neither", async () => {
    for (const [a, l] of [[ID.A1, PAID], [null, null]]) {
      await assert.rejects(db.query("insert into subscriptions (student_id, activity_id, lesson_id, teacher_id) values ($1, $2, $3, $4)", [ID.S7, a, l, ID.T1]), /subscriptions_one_parent/);
    }
  });
});

describe("paying for a lesson", () => {
  test("a confirmed payment opens the lesson and credits its coach 70%, the platform 30%, once", async () => {
    visitor = ID.S7;
    assert.equal((await pay()).status, 200);
    assert.equal((await enrolment()).status, "pending_payment");
    assert.deepEqual(await opens({ id: ID.S7 }), NONE, "a prompt alone opens nothing");
    await report("co-1");
    await report("co-1");
    const w = await wallets(db);
    assert.deepEqual([w.teacher(ID.T1), w.teacher(ID.T2), w.platform, w.ledgerRows], [350, 0, 150, 2]);
    assert.equal((await enrolment()).teacher_id, ID.T1);
    assert.equal((await pay()).status, 409, "already paid");
    assert.equal(prompts.length, 1);
  });

  test("how long it lasts follows the billing", async () => {
    for (const [billing, days] of [["month", 30], ["term", 90], ["lesson", null], ["one-time", null]] as const) {
      await db.exec(`set session_replication_role = replica; delete from wallet_ledger; delete from payment_transactions; delete from subscriptions where lesson_id is not null; reset session_replication_role;`);
      await db.query("update lessons set billing = $1 where id = $2", [billing, PAID]);
      await payInFull();
      const end = (await enrolment()).current_period_end;
      assert.equal(end && Math.round((end.getTime() - Date.now()) / 86_400_000), days, billing);
    }
  });

  test("when the paid time has ended, the student pays again and gets a new period on the same enrolment", async () => {
    await payInFull();
    const { id } = await enrolment();
    await db.query("update subscriptions set current_period_end = now() - interval '1 day' where id = $1", [id]);
    await payInFull();
    const now = await enrolment();
    assert.equal(now.id, id);
    assert.ok(now.current_period_end!.getTime() > Date.now() + 29 * 86_400_000);
    assert.equal((await wallets(db)).teacher(ID.T1), 700);
  });

  test("a cancelled payment opens nothing and can be tried again", async () => {
    visitor = ID.S7;
    await pay();
    await report("co-1", 1032);
    assert.deepEqual(await opens({ id: ID.S7 }), NONE);
    assert.equal((await wallets(db)).ledgerRows, 0);
    await payInFull();
  });

  test("refused: free, draft, unknown or ownerless lessons, both or neither id, no login, under-18 not approved, payments off", async () => {
    visitor = ID.S7;
    assert.equal((await pay({ lessonId: ID.L1 })).status, 400);
    assert.equal((await pay({ lessonId: ID.L2 })).status, 400);
    assert.equal((await pay({ lessonId: "99999999-0000-4000-8000-000000000001" })).status, 404);
    assert.equal((await pay({ lessonId: PAID, activityId: ID.A1 })).status, 400);
    assert.equal((await pay({})).status, 400);
    await db.query("update lessons set teacher_id = null where id = $1", [PAID]);
    assert.equal((await pay()).status, 400);
    await db.query("update lessons set teacher_id = $1 where id = $2", [ID.T1, PAID]);
    visitor = ID.S3;
    assert.equal((await pay()).status, 403);
    visitor = null;
    assert.equal((await pay()).status, 401);
    visitor = ID.S7;
    await db.query("update platform_settings set value = 'false' where key = 'payments_enabled'");
    const off = await pay();
    await db.query("update platform_settings set value = 'true' where key = 'payments_enabled'");
    assert.equal(off.status, 403);
    assert.match(off.body.error!, /this lesson yet/);
    assert.equal(prompts.length, 0);
  });

  test("a wrong amount goes to the admin's list, with the lesson's title", async () => {
    visitor = ID.S7;
    await pay();
    await report("co-1", 0, 400);
    assert.deepEqual(await opens({ id: ID.S7 }), NONE);
    const items = (await db.query<{ activity_title: string; coach_name: string }>("select * from payment_attention_items()")).rows;
    assert.deepEqual(items.map((i) => [i.activity_title, i.coach_name]), [["Paid lesson", "Teacher One"]]);
  });

  test("activities still work the same, and paying for a lesson doesn't join one or open messages", async () => {
    await db.query("update activities set price = 1000 where id = $1", [ID.A1]);
    await payInFull();
    assert.equal(await count("service", `select 1 from subscriptions where student_id = '${ID.S7}' and activity_id is not null`), 0);
    const talk = (await db.query<{ ok: boolean }>("select messaging_active_subscription($1, $2) ok", [ID.S7, ID.T1])).rows[0].ok;
    assert.equal(talk, false);
    assert.equal((await pay({ lessonId: undefined, activityId: ID.A1 })).status, 200);
    await report("co-2", 0, 1000);
    const w = await wallets(db);
    assert.deepEqual([w.teacher(ID.T1), w.teacher(ID.T2), w.platform], [350, 700, 450]);
  });
});

test("closing a coach's account: paid lessons are closed, free ones stay, and payment records are kept", async () => {
  await payInFull();
  const UNSOLD = "eeeeeeee-0000-4000-8000-0000000000cc";
  await db.exec(`insert into lessons (id, subject_id, teacher_id, title, status, price, billing) values ('${UNSOLD}', '${ID.SUBJECT}', '${ID.T1}', 'Unsold', 'published', 100, 'term');
    update teacher_profiles set wallet_balance = 0 where profile_id = '${ID.T1}';`);
  visitor = ID.T1;
  assert.deepEqual(await deleteMyAccount("DELETE"), { ok: true });
  const left = (await db.query<{ id: string }>("select * from lessons where id in ($1, $2, $3)", [PAID, UNSOLD, ID.L1])).rows as Record<string, unknown>[];
  const byId = new Map(left.map((l) => [l.id, l]));
  assert.deepEqual([byId.get(PAID)?.status, byId.get(PAID)?.video_url, byId.get(PAID)?.teacher_id], ["draft", null, null]);
  assert.equal(byId.has(UNSOLD), false);
  assert.deepEqual([byId.get(ID.L1)?.status, byId.get(ID.L1)?.teacher_id], ["published", null]);
  assert.ok(removedFiles.includes(`${PAID}/paid.pdf`) && !removedFiles.includes(`${ID.L1}/free.pdf`));
  assert.equal((await db.query("select 1 from payment_transactions where status = 'completed'")).rows.length, 1);
});

describe("turning it on, and undoing it", () => {
  const LESSON_COLUMNS = "select * from lessons order by id";
  const rules = async (d: PGlite) => ({
    functions: (await d.query("select oid::regprocedure::text n, pg_get_functiondef(oid) f, proacl::text a from pg_proc where pronamespace = 'public'::regnamespace and prokind = 'f' order by 1")).rows,
    policies: (await d.query("select * from pg_policies order by schemaname, tablename, policyname")).rows,
    constraints: (await d.query("select conname, pg_get_constraintdef(oid) d from pg_constraint where conrelid in ('lessons'::regclass, 'subscriptions'::regclass) order by 1")).rows,
  });

  test("existing lessons all become free and stay open; nothing else changes; the undo restores every rule", async () => {
    const d = await createTestDb({ upTo: "0035_z" });
    await seedWorld(d);
    const [before, was] = [(await d.query<object>(LESSON_COLUMNS)).rows, await rules(d)];
    const subs = (await d.query<object>("select * from subscriptions order by id")).rows;
    const seen = () => as(d, { id: ID.S7 }, async () => (await d.query("select id from lessons order by id")).rows);
    const visible = await seen();

    await d.exec(readMigration("0036_lesson_pricing.sql"));
    assert.deepEqual((await d.query(LESSON_COLUMNS)).rows, before.map((l) => ({ ...l, price: "0.00", billing: "free" })));
    assert.deepEqual((await d.query("select * from subscriptions order by id")).rows, subs.map((s) => ({ ...s, lesson_id: null })));
    assert.deepEqual(await seen(), visible);
    // The website released before this one doesn't send a price: its lessons are free.
    await d.query("insert into lessons (subject_id, teacher_id, title) values ($1, $2, 'From the old form')", [ID.SUBJECT, ID.T1]);
    await d.query("delete from lessons where title = 'From the old form'");

    const undo = readFileSync("supabase/rollback/0036_lesson_pricing_rollback.sql", "utf8");
    await d.query("update lessons set price = 100, billing = 'month' where id = $1", [ID.L1]);
    await assert.rejects(d.exec(undo), /can't be undone automatically/);
    await d.exec("rollback");
    await d.query("update lessons set price = 0, billing = 'free' where id = $1", [ID.L1]);
    await d.exec(undo);
    assert.deepEqual(await rules(d), was);
    assert.deepEqual((await d.query<{ id: string }>(LESSON_COLUMNS)).rows.map((l) => l.id), before.map((l) => (l as { id: string }).id));
  });
});
