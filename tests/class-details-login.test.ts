// Lesson videos, homework and class places need a login (0035), against the real migrations. Made-up people only.

import { before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { as, createTestDb, type Actor } from "./helpers/db";
import { ID, seedWorld } from "./helpers/seed";

const student: Actor = { id: ID.S7 };
const coach = (n: 1 | 2 | 4): Actor => ({ id: ID[`T${n}`] });
const admin: Actor = { id: ID.ADMIN };

async function setUp(upTo?: string): Promise<PGlite> {
  const d = await createTestDb(upTo ? { upTo } : undefined);
  await seedWorld(d);
  await d.exec(`
    update lessons set video_url = 'https://video.example/' || title;
    update activities set location = 'Hall ' || title;
    insert into assignments (lesson_id, title, instructions) values ('${ID.L1}', 'Homework', 'Read page 3'), ('${ID.L2}', 'Draft homework', 'Not yet');
    insert into activity_materials (activity_id, file_name, storage_path) values ('${ID.A1}', 'free.pdf', '${ID.A1}/free.pdf');
    insert into live_sessions (kind, activity_id, teacher_id, scheduled_at, duration_minutes) values ('activity', '${ID.A1}', '${ID.T2}', now() + interval '1 day', 60);
  `);
  return d;
}

const see = (d: PGlite, who: Actor) =>
  as(d, who, async () => {
    const list = async (sql: string) => (await d.query<{ v: string }>(sql)).rows.map((r) => r.v).sort();
    return {
      videos: await list("select video_url v from lessons"),
      homework: await list("select instructions v from assignments"),
      places: await list("select location v from activities"),
    };
  });
const rules = async (d: PGlite) =>
  new Map((await d.query<{ k: string; v: string }>(
    "select schemaname||'.'||tablename||'.'||policyname k, concat_ws('|', cmd, roles::text, qual, with_check) v from pg_policies")).rows.map((r) => [r.k, r.v]));

let db: PGlite;
let old: PGlite;
before(async () => {
  [db, old] = await Promise.all([setUp(), setUp("0034_z")]);
});

const PUBLISHED = {
  videos: ["https://video.example/Algebra", "https://video.example/Fractions"],
  homework: ["Read page 3"],
  places: ["Hall Chess club", "Hall Football club"],
};

test("a visitor who is not logged in could read these before, and reads nothing now", async () => {
  assert.deepEqual(await see(old, "anon"), PUBLISHED, "the gap this closes");
  assert.deepEqual(await see(db, "anon"), { videos: [], homework: [], places: [] });
});

test("a visitor can't add, change or delete them either", async () => {
  await as(db, "anon", async () => {
    for (const t of ["lessons", "activities"]) {
      assert.equal((await db.query(`update ${t} set title = 'x'`)).affectedRows, 0, t);
      assert.equal((await db.query(`delete from ${t}`)).affectedRows, 0, t);
    }
    assert.equal((await db.query("delete from assignments")).affectedRows, 0);
  });
});

test("students, coaches and admins see exactly what they saw before", async () => {
  assert.deepEqual(await see(db, student), PUBLISHED);
  for (const who of [student, coach(1), coach(2), coach(4), admin]) assert.deepEqual(await see(db, who), await see(old, who));
  assert.equal((await see(db, coach(1))).videos.length, 3, "own draft included");
  assert.equal((await see(db, coach(2))).videos.length, 2, "another coach's draft is not");
  assert.equal((await see(db, admin)).videos.length, 4);
});

test("a coach still adds, changes, publishes and deletes their own work", async () => {
  await as(db, coach(2), async () => {
    const id = (await db.query<{ id: string }>(
      "insert into activities (teacher_id, category, activity_type, title) values ($1, 'martial', 'Kenpo', 'New') returning id", [ID.T2])).rows[0].id;
    assert.equal((await db.query("update activities set status = 'published', location = 'Gym' where id = $1", [id])).affectedRows, 1);
    assert.equal((await db.query("delete from activities where id = $1", [id])).affectedRows, 1);
  });
  await as(db, coach(1), async () => {
    const id = (await db.query<{ id: string }>(
      "insert into lessons (teacher_id, subject_id, title) values ($1, $2, 'New') returning id", [ID.T1, ID.SUBJECT])).rows[0].id;
    await db.query("insert into assignments (lesson_id, title) values ($1, 'Task') returning id", [id]);
    assert.equal((await db.query("update lessons set status = 'published' where id = $1", [id])).affectedRows, 1);
    assert.equal((await db.query("delete from lessons where id = $1", [id])).affectedRows, 1);
  });
});

test("file names and class times still show to signed-in people, and not to visitors", async () => {
  const count = (who: Actor) => as(db, who, async () =>
    (await db.query<{ n: number }>("select ((select count(*) from activity_materials) + (select count(*) from live_sessions))::int n")).rows[0].n);
  assert.equal(await count(student), 2);
  assert.equal(await count("anon"), 0);
});

test("the server, which the public sharing pages use, still reads published work", async () => {
  assert.equal((await see(db, "service")).places.length, 3);
});

test("only the three read rules changed, and the rollback puts them back exactly", async () => {
  const [was, now] = [await rules(old), await rules(await createTestDb({ upTo: "0035_z" }))];
  assert.deepEqual([...now.keys()].sort(), [...was.keys()].sort());
  assert.deepEqual([...now].filter(([k, v]) => was.get(k) !== v).map(([k]) => k).sort(), [
    "public.activities.activities_read_published_or_own", "public.assignments.assignments_read", "public.lessons.lessons_read_published_or_own",
  ]);
  const d = await createTestDb({ upTo: "0035_z" });
  await d.exec(readFileSync("supabase/rollback/0035_login_for_class_details_rollback.sql", "utf8"));
  assert.deepEqual(await rules(d), was);
});
