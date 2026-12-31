// The ready-written starter questions, put into a real Postgres the way an administrator does it.

import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb } from "./helpers/db";
import { seedWorld, ID } from "./helpers/seed";
import { fakeAdmin } from "./helpers/fake-admin";
import * as s from "@/lib/revision/service";
import { starterQuestions } from "@/lib/revision/starter";

describe("starter questions", () => {
  let db: PGlite;
  let admin: s.Admin;
  const all = starterQuestions();
  before(async () => {
    db = await createTestDb();
    await seedWorld(db);
    admin = fakeAdmin(db) as unknown as s.Admin;
    await db.exec("insert into subjects (name, level) values ('English','primary'),('Kiswahili','primary'),('Science & Technology','primary'),('Social Studies','primary'),('Christian Religious Education','primary'),('Creative Arts','primary')");
  });

  test("they all wait for an administrator, a subject MTH doesn't have is skipped, and a second press adds only what is missing", async () => {
    const missing = all.filter((q) => q.subject === "Agriculture").length;
    assert.ok(missing > 0);
    const first = await s.importQuestions(admin, ID.ADMIN, all);
    assert.deepEqual(first, { ok: true, added: all.length - missing, skipped: missing });
    assert.deepEqual((await db.query("select distinct status, origin from revision_questions")).rows, [{ status: "in_review", origin: "ai" }]);
    await db.exec("insert into subjects (name, level) values ('Agriculture','primary')");
    assert.deepEqual(await s.importQuestions(admin, ID.ADMIN, all), { ok: true, added: missing, skipped: all.length - missing });
    assert.deepEqual(await s.importQuestions(admin, ID.ADMIN, all), { ok: true, added: 0, skipped: all.length });
    assert.equal((await s.listQuestions(admin, ID.ADMIN, { status: "in_review" }, 1, 0)).total, all.length);
  });

  test("until one is approved, students get nothing; the clock is shorter when there are fewer questions than asked for", async () => {
    const subjectId = (await db.query<{ id: string }>("select id from subjects where name = 'Mathematics' and level = 'junior'")).rows[0].id;
    const start = () => s.startAttempt(admin, ID.S1, { requestId: randomUUID(), mode: "timed", grade: "G8", subjectId, count: 20 });
    assert.equal((await start()).ok, false);
    const { items } = await s.listQuestions(admin, ID.ADMIN, { grade: "G8", subjectId }, 100, 0);
    for (const q of items.slice(0, 5)) assert.ok((await s.reviewQuestions(admin, ID.ADMIN, [{ id: q.id, version: q.version }], "approve", "")).ok);
    const r = await start();
    assert.ok(r.ok);
    const { rows } = await db.query<{ n: number; minutes: number }>(
      "select (select count(*)::int from revision_attempt_items where attempt_id = a.id) n, round(extract(epoch from deadline_at - started_at) / 60)::int minutes from revision_attempts a where id = $1", [r.id]);
    assert.deepEqual(rows, [{ n: 5, minutes: 8 }]); // a quarter of the 30 minutes for 20 questions, rounded up
  });

  test("PP1 religious questions start by topic only, so CRE and IRE never mix", async () => {
    const { rows: [q] } = await db.query<{ id: string; version: number; topic_id: string; subject_id: string }>(
      "select q.id, q.version, q.topic_id, q.subject_id from revision_questions q join subjects s on s.id = q.subject_id where q.grade_code = 'PP1' and s.name = 'Religious Education Activities' limit 1");
    assert.ok((await s.reviewQuestions(admin, ID.ADMIN, [{ id: q.id, version: q.version }], "approve", "")).ok);
    for (const mode of ["quick", "exam", "timed"] as const) {
      const r = await s.startAttempt(admin, ID.S1, { requestId: randomUUID(), mode, grade: "PP1", subjectId: q.subject_id, count: 5 });
      assert.deepEqual(r, { ok: false, message: "Please choose CRE or IRE, and then a topic." }, mode);
    }
    assert.ok((await s.startAttempt(admin, ID.S1, { requestId: randomUUID(), mode: "topic", grade: "PP1", topicId: q.topic_id, count: 5 })).ok);
  });

  test("a doubtful short answer waits for a teacher with the reason, and the teacher's mark counts", async () => {
    const q = (await db.query<{ id: string; version: number; topic_id: string }>("select id, version, topic_id from revision_questions where seed_key = 'g8-kiswahili-ushairi-4'")).rows[0];
    assert.ok((await s.reviewQuestions(admin, ID.ADMIN, [{ id: q.id, version: q.version }], "approve", "")).ok);
    const r = await s.startAttempt(admin, ID.S1, { requestId: randomUUID(), mode: "topic", topicId: q.topic_id });
    assert.ok(r.ok);
    assert.ok((await s.saveAnswer(admin, ID.S1, r.id, 1, { text: "Vina ni idadi ya silabi, mizani ni sauti zinazofanana" })).ok);
    assert.ok((await s.submitAttempt(admin, ID.S1, r.id)).ok);
    const queue = await s.getMarkingQueue(admin, ID.ADMIN);
    assert.equal(queue.length, 1);
    assert.match(queue[0].why ?? "", /swapped/);
    assert.ok((await s.markWrittenAnswer(admin, ID.ADMIN, queue[0].id, 0, "Umebadilisha mizani na vina.")).ok);
    assert.equal((await s.getMarkingQueue(admin, ID.ADMIN)).length, 0);
    const { rows } = await db.query<{ marks: number; waiting: number }>("select marks_obtained::int marks, review_count waiting from revision_attempts where id = $1", [r.id]);
    assert.deepEqual(rows, [{ marks: 0, waiting: 0 }]);
  });
});
