// Bringing stricter marking words to starter questions that are already approved on a site: a real database, the real
// service code. The point of most of these is what must NOT change.

import { before, beforeEach, afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb } from "./helpers/db";
import { seedWorld, ID } from "./helpers/seed";
import { fakeAdmin } from "./helpers/fake-admin";
import * as s from "@/lib/revision/service";
import { MARKING_CHANGES, lookAtMarking, updateMarking } from "@/lib/revision/marking-update";
import { starterQuestions } from "@/lib/revision/starter";
import { DECISIONS } from "@/lib/revision/starter/decisions";

const all = starterQuestions();
const changed = new Map(MARKING_CHANGES.map((c) => [c.key, c.was]));
const asItWas = all.filter((q) => /^g(4|5|6|7|8|9|10)-/.test(q.key))
  .map((q) => (changed.has(q.key) ? { ...q, points: q.points!.map((p, i) => ({ ...p, keywords: changed.get(q.key)![i] })) } : q));
const N = MARKING_CHANGES.length;

describe("updating the marking words of approved questions", () => {
  let db: PGlite, admin: s.Admin;
  const one = async <T>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows[0];
  const approved = async () => (await one<{ n: number }>("select count(*)::int n from revision_questions where status = 'approved'")).n;
  const look = async () => {
    const rows = await lookAtMarking(admin, ID.ADMIN, all, DECISIONS);
    return Object.fromEntries((["old", "new", "different", "missing"] as const).map((x) => [x, rows.filter((r) => r.state === x).length]));
  };
  const update = (who: string = ID.ADMIN) => updateMarking(admin, who, all, DECISIONS);
  // Everything except the marking words and the approval, for every question.
  const rest = async () => (await one<{ h: string }>(`select md5(string_agg(jsonb_build_array(q.seed_key, q.id, q.topic_id, q.kind, q.difficulty, q.prompt, q.figure, q.explanation, q.common_mistake, q.marks, q.exam_style,
    q.origin, q.source_note, q.content_hash, k.accepted, k.model_answer, (select jsonb_agg(p.value - 'keywords' order by p.ordinality) from jsonb_array_elements(k.marking_points) with ordinality p),
    (select jsonb_agg(jsonb_build_array(o.body, o.is_correct) order by o.position) from revision_options o where o.question_id = q.id))::text, '|' order by q.seed_key)) h
    from revision_questions q join revision_answer_keys k on k.question_id = q.id`)).h;
  const others = async () => (await one<{ h: string }>("select md5(string_agg(q::text || k.marking_points::text, '|' order by q.seed_key)) h from revision_questions q join revision_answer_keys k on k.question_id = q.id where not q.seed_key = any($1)", [[...changed.keys()]])).h;

  before(async () => {
    db = await createTestDb();
    await seedWorld(db);
    for (const name of new Set(all.map((q) => q.subject))) for (const level of ["primary", "junior", "senior"]) {
      await db.query("insert into subjects (name, level) select $1, $2::text where not exists (select 1 from subjects where name = $1 and level = $2::text)", [name, level]);
    }
    admin = fakeAdmin(db) as unknown as s.Admin;
    const added = await s.importQuestions(admin, ID.ADMIN, asItWas);
    assert.ok(added.ok && added.added === asItWas.length);
    await db.query("update revision_questions set status = 'approved', reviewed_by = $1, reviewed_at = now()", [ID.ADMIN]);
  });
  beforeEach(() => db.exec("begin"));
  afterEach(() => db.exec("rollback"));

  test("the list holds exactly the 138, and each really differs in its marking words only", () => {
    assert.equal(N, 138); // 44 on 31 December 2026, then 115 more, 21 of them for a second time
    assert.equal(changed.size, 138);
    for (const { key, was } of MARKING_CHANGES) {
      const q = all.find((x) => x.key === key)!;
      assert.equal(q.points!.length, was.length, key);
      assert.notDeepEqual(q.points!.map((p) => p.keywords), was, key);
      assert.ok(was.every((w) => w.length > 0), key);
    }
  });

  test("looking changes nothing", async () => {
    const h = [await rest(), await others()];
    assert.deepEqual(await look(), { old: N, new: 0, different: 0, missing: 0 });
    assert.deepEqual([await rest(), await others()], h);
  });

  test("it changes those and nothing else, and all of them stay approved with an honest note", async () => {
    const h = [await rest(), await others()], n = await approved();
    assert.deepEqual(await update(), { ok: true, done: N, left: 0 });
    assert.deepEqual(await look(), { old: 0, new: N, different: 0, missing: 0 });
    assert.deepEqual([await rest(), await others()], h);
    assert.equal(await approved(), n);
    // The same as on the practice site, word for word.
    for (const d of DECISIONS.filter((x) => changed.has(x.key))) {
      const q = await one<{ f: string; note: string; by: string }>("select _revision_fingerprint(id) f, review_note note, reviewed_by by from revision_questions where seed_key = $1", [d.key]);
      assert.deepEqual([q.f, q.note, q.by], [d.fingerprint, d.note, ID.ADMIN], d.key);
      assert.match(q.note, /not read one by one/);
    }
    assert.deepEqual(await update(), { ok: true, done: 0, left: 0 });
  });

  test("a finished test, and one in progress, keep their own copy of the marking and their marks", async () => {
    const { key } = MARKING_CHANGES[0], grade = all.find((q) => q.key === key)!.grade;
    await db.query("update student_profiles set grade = $1", [`Grade ${grade.slice(1)}`]);
    const { id: topicId } = await one<{ id: string }>("select topic_id id from revision_questions where seed_key = $1", [key]);
    const begin = async () => {
      const r = await s.startAttempt(admin, ID.S1, { requestId: randomUUID(), mode: "topic", grade, topicId, count: 50 });
      assert.ok(r.ok, r.ok ? "" : r.message);
      return r.id;
    };
    const finished = await begin();
    const { position } = await one<{ position: number }>("select i.position from revision_attempt_items i join revision_questions q on q.id = i.question_id where i.attempt_id = $1 and q.seed_key = $2", [finished, key]);
    assert.ok((await s.saveAnswer(admin, ID.S1, finished, position, { text: all.find((q) => q.key === key)!.model_answer! })).ok);
    assert.ok((await s.submitAttempt(admin, ID.S1, finished)).ok);
    const open = await begin();
    const saved = async () => (await db.query("select i.* from revision_attempt_items i where attempt_id = any($1) order by attempt_id, position", [[finished, open]])).rows;
    const was = await saved();
    assert.ok(was.some((i) => (i as { outcome: string }).outcome === "correct"));
    assert.deepEqual(await update(), { ok: true, done: N, left: 0 });
    assert.deepEqual(await saved(), was);
    assert.ok((await s.submitAttempt(admin, ID.S1, open)).ok);
  });

  test("a question somebody edited, stopped using or sent back is left exactly as it is", async () => {
    const [a, b, c, d] = MARKING_CHANGES.map((x) => x.key);
    await db.query("update revision_questions set explanation = explanation || ' Edited.' where seed_key = $1", [a]);
    await db.query("update revision_answer_keys set marking_points = jsonb_set(marking_points, '{0,keywords}', '[\"mine\"]') where question_id = (select id from revision_questions where seed_key = $1)", [b]);
    await db.query("update revision_questions set status = 'retired' where seed_key = $1", [c]);
    await db.query("update revision_questions set status = 'in_review' where seed_key = $1", [d]);
    const four = async () => JSON.stringify((await db.query("select q.*, k.* from revision_questions q join revision_answer_keys k on k.question_id = q.id where q.seed_key = any($1) order by q.seed_key", [[a, b, c, d]])).rows);
    const was = await four();
    assert.deepEqual(await look(), { old: N - 4, new: 0, different: 4, missing: 0 });
    assert.deepEqual(await update(), { ok: true, done: N - 4, left: 0 });
    assert.equal(await four(), was);
  });

  test("questions this site does not have are not added", async () => {
    await db.query("delete from revision_questions where seed_key = any($1)", [MARKING_CHANGES.slice(0, 3).map((x) => x.key)]);
    assert.deepEqual(await update(), { ok: true, done: N - 3, left: 0 });
    assert.deepEqual(await look(), { old: 0, new: N - 3, different: 0, missing: 3 });
  });

  test("stopped halfway, the rest can be done later, and one saved but not yet approved is brought back by the approvals button", async () => {
    let calls = 0;
    const breaks = { ...admin, rpc: (name: string, args: object) => name === "revision_review_questions" && ++calls > 5 ? Promise.resolve({ data: null, error: { message: "connection lost" } }) : (admin as unknown as { rpc: (n: string, a: object) => unknown }).rpc(name, args) } as unknown as s.Admin;
    const r = await updateMarking(breaks, ID.ADMIN, all, DECISIONS);
    assert.deepEqual(r, { ok: true, done: 5, left: N - 5 });
    assert.deepEqual(await s.carryDecisions(admin, ID.ADMIN, DECISIONS), { ok: true, done: N - 5 });
    assert.deepEqual(await look(), { old: 0, new: N, different: 0, missing: 0 });
  });

  test("only an administrator may look or update", async () => {
    await db.exec("rollback"); // a refusal would spoil the transaction; nothing may change here anyway
    for (const who of [ID.T1, ID.S1]) {
      for (const tried of [() => update(who), () => lookAtMarking(admin, who, all, DECISIONS)]) {
        await assert.rejects(tried(), /not_allowed/);
      }
    }
    assert.deepEqual(await look(), { old: N, new: 0, different: 0, missing: 0 });
  });
});
