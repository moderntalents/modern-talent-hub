// Who can open class files, see their names, and see live-class entries (0034), against the real migrations.
// Made-up people and files only.

import { before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { as, createTestDb, type Actor } from "./helpers/db";
import { ID, seedWorld } from "./helpers/seed";
import { completeAsExpected, driveTo, type PaymentRef, type Status } from "./helpers/payments";

let db: PGlite;
const PAID = "ffffffff-0000-4000-8000-0000000000aa"; // T2, published, KSh 200
const student = (n: number): Actor => ({ id: ID[`S${n}` as keyof typeof ID] });
const coach = (n: number): Actor => ({ id: ID[`T${n}` as keyof typeof ID] });
const admin: Actor = { id: ID.ADMIN };

async function setUp(): Promise<PGlite> {
  const d = await createTestDb();
  await seedWorld(d);
  await d.exec(`
    insert into activities (id, teacher_id, category, activity_type, title, status, price, billing)
      values ('${PAID}', '${ID.T2}', 'martial', 'Kenpo', 'Paid class', 'published', 200, 'month');
    insert into activity_materials (activity_id, file_name, storage_path) values
      ('${ID.A1}', 'free.pdf', '${ID.A1}/free.pdf'), ('${ID.A3}', 'draft.pdf', '${ID.A3}/draft.pdf'), ('${PAID}', 'paid.pdf', '${PAID}/paid.pdf');
    insert into lesson_materials (lesson_id, file_name, storage_path) values
      ('${ID.L1}', 'lesson.pdf', '${ID.L1}/lesson.pdf'), ('${ID.L2}', 'lesson-draft.pdf', '${ID.L2}/lesson-draft.pdf');
    insert into storage.objects (bucket_id, name)
      select 'activity-materials', storage_path from activity_materials union all select 'lesson-materials', storage_path from lesson_materials;
    insert into storage.objects (bucket_id, name) values ('activity-materials', 'loose.pdf'), ('activity-materials', 'not-an-id/odd.pdf');
    insert into live_sessions (kind, activity_id, teacher_id, scheduled_at, duration_minutes) values ('activity', '${ID.A1}', '${ID.T2}', now() + interval '1 day', 60);
  `);
  return d;
}

const list = (actor: Actor, sql: string, d = db) =>
  as(d, actor, async () => (await d.query<{ v: string }>(sql)).rows.map((r) => r.v).sort());
const FILES = "select reverse(split_part(reverse(name), '/', 1)) v from storage.objects where bucket_id in ('activity-materials', 'lesson-materials')";
const NAMES = "select file_name v from activity_materials union all select file_name from lesson_materials";
const LIVE = "select id::text v from live_sessions";
const files = (actor: Actor) => list(actor, FILES);
const names = (actor: Actor) => list(actor, NAMES);
const live = async (actor: Actor) => (await list(actor, LIVE)).length;

before(async () => {
  db = await setUp();
});

test("a visitor who is not logged in gets no files, no file names and no live-class entries", async () => {
  assert.deepEqual(await files("anon"), []);
  assert.deepEqual(await names("anon"), []);
  assert.equal(await live("anon"), 0);
});

test("a student enrolled in a free class opens that class's files and published lessons, and no other class's", async () => {
  assert.deepEqual(await files(student(1)), ["free.pdf", "lesson.pdf"]);
});

test("adults who are not enrolled, or have not paid, open no activity files", async () => {
  assert.deepEqual(await files(student(7)), ["lesson.pdf"], "not enrolled");
  assert.deepEqual(await files(student(5)), ["lesson.pdf"], "waiting for payment");
});

test("they still see the names of published files and the class time, as the app shows them before joining", async () => {
  assert.deepEqual(await names(student(7)), ["free.pdf", "lesson.pdf", "paid.pdf"]);
  assert.equal(await live(student(7)), 1);
});

test("under-18s: approval pending, refused or no age given means no access, even with an active enrolment", async () => {
  await db.query(`insert into subscriptions (student_id, activity_id, teacher_id, status)
    select x, '${ID.A1}', '${ID.T2}', 'active' from unnest(array['${ID.S2}', '${ID.S3}', '${ID.S4}', '${ID.S6}']::uuid[]) x`);
  for (const [n, why] of [[3, "pending"], [4, "no age"], [6, "refused"]] as const) {
    assert.deepEqual(await files(student(n)), [], `${why}: files`);
    assert.deepEqual(await names(student(n)), [], `${why}: names`);
    assert.equal(await live(student(n)), 0, `${why}: live classes`);
  }
  assert.deepEqual(await files(student(2)), ["free.pdf", "lesson.pdf"], "approved by a parent");
  await db.query("update age_records set consent_status = 'granted' where profile_id = $1", [ID.S3]);
  assert.deepEqual(await files(student(3)), ["free.pdf", "lesson.pdf"], "opens as soon as the parent approves");
  await db.query("update age_records set consent_status = 'declined' where profile_id = $1", [ID.S3]);
  assert.deepEqual(await files(student(3)), [], "and closes if approval is withdrawn");
});

test("a coach opens their own files, drafts included, and never another coach's activity files or drafts", async () => {
  assert.deepEqual(await files(coach(2)), ["draft.pdf", "free.pdf", "lesson.pdf", "paid.pdf"], "owner of the activities");
  assert.deepEqual(await files(coach(1)), ["lesson-draft.pdf", "lesson.pdf"], "owner of the lessons");
  assert.deepEqual(await files(coach(4)), ["lesson.pdf"], "another coach");
  assert.deepEqual(await names(coach(4)), ["free.pdf", "lesson.pdf", "paid.pdf"], "another coach sees no draft's file names");
});

test("a coach can still upload to, replace and delete from their own draft, and not in anyone else's class", async () => {
  await as(db, coach(2), async () => {
    const up = await db.query("insert into storage.objects (bucket_id, name) values ('activity-materials', $1) returning name", [`${ID.A3}/new.pdf`]);
    assert.equal(up.rows.length, 1);
    await db.query("insert into activity_materials (activity_id, file_name, storage_path) values ($1, 'new.pdf', $2) returning id", [ID.A3, `${ID.A3}/new.pdf`]);
    assert.equal((await db.query("delete from storage.objects where name = $1", [`${ID.A3}/new.pdf`])).affectedRows, 1);
    assert.equal((await db.query("delete from activity_materials where file_name = 'new.pdf'")).affectedRows, 1);
  });
  for (const who of [coach(4), student(1), student(7), "anon"] as Actor[]) {
    await as(db, who, async () => {
      await assert.rejects(db.query("insert into storage.objects (bucket_id, name) values ('activity-materials', $1)", [`${ID.A1}/bad.pdf`]));
      assert.equal((await db.query("delete from storage.objects where name = $1", [`${ID.A1}/free.pdf`])).affectedRows, 0);
      assert.equal((await db.query("update storage.objects set name = 'x' where name = $1", [`${ID.A1}/free.pdf`])).affectedRows, 0);
    });
  }
});

test("an administrator opens everything", async () => {
  assert.equal((await files(admin)).length, 7);
  assert.equal((await names(admin)).length, 5);
});

test("a priced class opens only after a confirmed payment, and closes when the paid time ends", async () => {
  const sub = (await db.query<{ id: string }>(
    "insert into subscriptions (student_id, activity_id, teacher_id) values ($1, $2, $3) returning id", [ID.S7, PAID, ID.T2])).rows[0].id;
  const opens = async () => (await files(student(7))).includes("paid.pdf");
  assert.equal(await opens(), false, "joined but not paid");

  const newPayment = async (): Promise<PaymentRef> => {
    const id = (await db.query<{ id: string }>(
      "insert into payment_transactions (subscription_id, student_id, teacher_id, amount, provider, status) values ($1, $2, $3, 200, 'mpesa', 'pending') returning id",
      [sub, ID.S7, ID.T2])).rows[0].id;
    return { id, subscriptionId: sub, student: ID.S7, teacher: ID.T2, amount: 200 };
  };

  for (const status of ["pending", "failed", "cancelled", "expired", "review"] as Status[]) {
    await db.exec("begin");
    await driveTo(db, await newPayment(), status);
    assert.equal(await opens(), false, `payment ${status}`);
    await db.exec("rollback");
  }
  await assert.rejects(as(db, "service", () => db.query("update subscriptions set status = 'active' where id = $1", [sub])), /must be paid/, "even the server can't skip payment");

  assert.ok((await completeAsExpected(db, await newPayment())).ok);
  assert.equal(await opens(), true, "payment confirmed");
  assert.equal((await files(student(5))).includes("paid.pdf"), false, "someone else's payment opens nothing");

  await db.query("update subscriptions set current_period_end = now() - interval '1 minute' where id = $1", [sub]);
  assert.equal(await opens(), false, "paid month has ended");
  await assert.rejects(db.query("update subscriptions set current_period_end = null where id = $1", [sub]), /must be paid/, "more time needs a new payment");
});

test("cancelled and expired enrolments, and unpublished classes, close the files", async () => {
  for (const status of ["cancelled", "expired"]) {
    await db.exec("begin");
    await db.query("update subscriptions set status = $1 where student_id = $2", [status, ID.S1]);
    assert.deepEqual(await files(student(1)), ["lesson.pdf"], status);
    await db.exec("rollback");
  }
  await db.query("update activities set status = 'draft' where id = $1", [ID.A1]);
  assert.deepEqual(await files(student(1)), ["lesson.pdf"], "unpublished");
  assert.ok((await files(coach(2))).includes("free.pdf"), "the coach keeps it");
  await db.query("update activities set status = 'published' where id = $1", [ID.A1]);
});

test("a student who joined while the class was free keeps access after a price is added", async () => {
  await db.query("update activities set price = 50 where id = $1", [ID.A1]);
  assert.ok((await files(student(1))).includes("free.pdf"));
  await db.query("update activities set price = 0 where id = $1", [ID.A1]);
});

test("students can't make themselves enrolled, and nobody can ask about another person's approval", async () => {
  await assert.rejects(as(db, student(7), () =>
    db.query("insert into subscriptions (student_id, activity_id, teacher_id, status) values ($1, $2, $3, 'active')", [ID.S7, ID.A2, ID.T4])));
  await assert.rejects(as(db, student(7), () => db.query("select age_cleared($1)", [ID.S3])), /permission denied/);
  await assert.rejects(as(db, "anon", () => db.query("select caller_age_cleared()")), /permission denied/);
  await assert.rejects(as(db, "anon", () => db.query("select caller_can_open_activity_files('x')")), /permission denied/);
});

test("the rollback puts back exactly the rules that were there before", async () => {
  const rules = async (d: PGlite) => (await d.query("select schemaname, tablename, policyname, cmd, roles::text, qual, with_check from pg_policies order by 1, 2, 3")).rows;
  const old = await rules(await createTestDb({ upTo: "0033_z" }));
  const d = await createTestDb({ upTo: "0034_z" });
  assert.notDeepEqual(await rules(d), old);
  await d.exec(readFileSync("supabase/rollback/0034_protect_class_files_rollback.sql", "utf8"));
  assert.deepEqual(await rules(d), old);
  assert.equal((await d.query("select 1 from pg_proc where proname in ('caller_age_cleared', 'caller_can_open_activity_files')")).rows.length, 0);
});

test("only the five read rules changed", async () => {
  const rules = async (d: PGlite) => new Map((await d.query<{ k: string; v: string }>(
    "select schemaname||'.'||tablename||'.'||policyname k, concat_ws('|', cmd, roles::text, qual, with_check) v from pg_policies")).rows.map((r) => [r.k, r.v]));
  const [old, now] = [await rules(await createTestDb({ upTo: "0033_z" })), await rules(await createTestDb({ upTo: "0034_z" }))];
  assert.deepEqual([...now.keys()].sort(), [...old.keys()].sort());
  assert.deepEqual([...now].filter(([k, v]) => old.get(k) !== v).map(([k]) => k).sort(), [
    "public.activity_materials.activity_materials_read", "public.lesson_materials.lesson_materials_read", "public.live_sessions.live_sessions_read",
    "storage.objects.activity_materials_storage_read", "storage.objects.lesson_materials_storage_read",
  ]);
});
