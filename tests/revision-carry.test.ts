// Carrying decisions made on the practice site to another site: two separate databases, the real service code.
// The point of most of these is what must NOT open for students.

import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb } from "./helpers/db";
import { seedWorld, ID } from "./helpers/seed";
import { fakeAdmin } from "./helpers/fake-admin";
import * as s from "@/lib/revision/service";
import { starterQuestions } from "@/lib/revision/starter";
import type { StarterQuestion } from "@/lib/revision/starter/parse";
import { DECISIONS, startersToAdd } from "@/lib/revision/starter/decisions";

const all = starterQuestions();
const maths = all.filter((q) => q.subject === "Mathematics" && q.grade === "G4");
const key = (i: number) => maths[i].key;

async function site(items: StarterQuestion[]): Promise<{ db: PGlite; admin: s.Admin }> {
  const db = await createTestDb();
  await seedWorld(db);
  const names = [...new Set(all.map((q) => q.subject))];
  for (const name of names) for (const level of ["pre_primary", "primary", "junior"]) {
    await db.query("insert into subjects (name, level) select $1, $2::text where not exists (select 1 from subjects where name = $1 and level = $2::text)", [name, level]);
  }
  const admin = fakeAdmin(db) as unknown as s.Admin;
  assert.ok((await s.importQuestions(admin, ID.ADMIN, items)).ok);
  return { db, admin };
}
const status = async (db: PGlite, k: string) => (await db.query<{ status: string }>("select status from revision_questions where seed_key = $1", [k])).rows[0]?.status;
const approvedCount = async (db: PGlite) => (await db.query<{ n: number }>("select count(*)::int n from revision_questions where status = 'approved'")).rows[0].n;
const states = async (admin: s.Admin, d: s.Decision[]) => Object.fromEntries((await s.lookAtDecisions(admin, ID.ADMIN, d)).items.map((i) => [i.key, i.state]));

describe("carrying decisions to another site", () => {
  let decisions: s.Decision[];

  before(async () => {
    const { db, admin } = await site(maths);
    const decide = async (k: string, action: s.ReviewAction, note = "") => {
      const { id, version } = (await db.query<{ id: string; version: number }>("select id, version from revision_questions where seed_key = $1", [k])).rows[0];
      assert.ok((await s.reviewQuestions(admin, ID.ADMIN, [{ id, version }], action, note)).ok);
    };
    for (const i of [0, 1, 2, 3, 4]) await decide(key(i), "approve");
    await decide(key(5), "reject", "Too hard");
    await decide(key(6), "approve");
    await decide(key(6), "retire");
    decisions = (await db.query<{ d: s.Decision[] }>("select _revision_decisions() d")).rows[0].d;
  });

  test("only approved and rejected questions are saved, never one that is waiting or no longer used", () => {
    assert.deepEqual(decisions.map((d) => [d.key, d.decision]).sort(), [0, 1, 2, 3, 4, 5].map((i) => [key(i), i === 5 ? "rejected" : "approved"]).sort());
    assert.ok(decisions.every((d) => /^[0-9a-f]{64}$/.test(d.fingerprint) && /^\d{4}-\d\d-\d\d$/.test(d.at) && d.by));
  });

  test("looking changes nothing; bringing in repeats exactly those decisions, once, and writes down where they came from", async () => {
    const { db, admin } = await site(maths);
    assert.ok(Object.values(await states(admin, decisions)).every((x) => x === "ready"));
    assert.equal(await approvedCount(db), 0);
    assert.deepEqual(await s.carryDecisions(admin, ID.ADMIN, decisions), { ok: true, done: 6 });
    assert.equal(await approvedCount(db), 5);
    assert.equal(await status(db, key(5)), "rejected");
    assert.equal(await status(db, key(6)), "in_review");
    assert.equal(await status(db, key(7)), "in_review");
    const { rows } = await db.query<{ action: string; note: string; actor_id: string }>(
      "select e.action, e.note, e.actor_id from revision_review_events e join revision_questions q on q.id = e.question_id where q.seed_key = $1 order by e.id desc limit 1", [key(0)]);
    assert.equal(rows[0].action, "approve");
    assert.equal(rows[0].actor_id, ID.ADMIN);
    assert.match(rows[0].note, /^Carried over from the practice site, where .+ approved it on \d{4}-\d\d-\d\d$/);
    assert.deepEqual(await s.carryDecisions(admin, ID.ADMIN, decisions), { ok: true, done: 0 });
  });

  test("a question that differs in anything a reviewer reads stays hidden", async () => {
    const { db, admin } = await site(maths);
    const choice = maths.find((q) => q.kind === "multiple_choice")!.key, written = maths.find((q) => q.kind === "short_answer")!.key, blank = maths.find((q) => q.kind === "fill_blank")!.key;
    const q = (k: string) => `(select id from revision_questions where seed_key = '${k}')`;
    const changes: [string, string][] = [
      [choice, "update revision_questions set explanation = explanation || ' Really.' where id = $"],
      [choice, "update revision_questions set common_mistake = 'Something else' where id = $"],
      [choice, "update revision_questions set prompt = prompt || '!' where id = $"],
      [choice, "update revision_questions set difficulty = case difficulty when 'easy' then 'advanced' else 'easy' end where id = $"],
      [choice, "update revision_questions set figure = '{\"type\":\"fraction\",\"parts\":5,\"shaded\":1}' where id = $"],
      [choice, "update revision_options set is_correct = false where question_id = $"],
      [choice, "update revision_options set body = body || '0' where position = 3 and question_id = $"],
      [choice, "update revision_topics set name = 'Another topic' where id = (select topic_id from revision_questions where id = $)"],
      [written, "update revision_questions set marks = 5 where id = $"],
      [written, "update revision_answer_keys set marking_points = jsonb_set(marking_points, '{0,keywords}', '[\"anything\"]') where question_id = $"],
      [written, "update revision_answer_keys set model_answer = 'Something else' where question_id = $"],
      [blank, "update revision_answer_keys set accepted = accepted || array['5'] where question_id = $"],
    ];
    for (const [k, sql] of changes) {
      const { f } = (await db.query<{ f: string }>(`select _revision_fingerprint(${q(k)}) f`)).rows[0];
      const d: s.Decision[] = [{ key: k, decision: "approved", fingerprint: f, at: "2026-12-29", by: "A", note: null }];
      assert.deepEqual(await states(admin, d), { [k]: "ready" }, sql);
      await db.exec("begin");
      await db.exec(sql.replace("$", () => q(k)));
      assert.deepEqual(await states(admin, d), { [k]: "different" }, sql);
      assert.deepEqual(await s.carryDecisions(admin, ID.ADMIN, d), { ok: true, done: 0 }, sql);
      assert.equal(await approvedCount(db), 0, sql);
      await db.exec("rollback");
    }
  });

  test("a decision already made on this site is kept, an unknown question is reported, and an edited one must be read again", async () => {
    const { db, admin } = await site(maths.slice(0, 4));
    const row = async (i: number) => (await db.query<{ id: string; version: number }>("select id, version from revision_questions where seed_key = $1", [key(i)])).rows[0];
    assert.ok((await s.reviewQuestions(admin, ID.ADMIN, [await row(0)], "reject", "Not here")).ok);
    await db.query("update revision_questions set explanation = explanation || ' Edited.', version = version + 1 where seed_key = $1", [key(1)]);
    const seen = await states(admin, decisions);
    assert.deepEqual([0, 1, 2, 3, 4].map((i) => seen[key(i)]), ["decided", "different", "ready", "ready", "missing"]);
    assert.deepEqual(await s.carryDecisions(admin, ID.ADMIN, decisions), { ok: true, done: 2 });
    assert.deepEqual([await status(db, key(0)), await status(db, key(1)), await status(db, key(2))], ["rejected", "in_review", "approved"]);
  });

  test("only an administrator may look or bring in, and a broken list is refused whole", async () => {
    const { db, admin } = await site(maths);
    for (const who of [ID.T1, ID.S1]) {
      await assert.rejects(s.lookAtDecisions(admin, who, decisions), /not_allowed/);
      assert.equal((await s.carryDecisions(admin, who, decisions)).ok, false);
    }
    assert.equal((await s.carryDecisions(admin, ID.ADMIN, [...decisions, { ...decisions[0], decision: "retired" as "approved" }])).ok, false);
    assert.equal((await s.carryDecisions(admin, ID.ADMIN, [...decisions, { ...decisions[0], fingerprint: "" }])).ok, false);
    assert.equal(await approvedCount(db), 0);
  });
});

test("every decision that ships with the app matches a starter question that ships with the app", async () => {
  assert.equal(new Set(DECISIONS.map((d) => d.key)).size, DECISIONS.length);
  if (DECISIONS.length === 0) return;
  const { db, admin } = await site(all);
  const wrong = (await s.lookAtDecisions(admin, ID.ADMIN, DECISIONS)).items.filter((i) => i.state !== "ready");
  assert.deepEqual(wrong, []);
  // More than the 1,000 the database takes at once: every one still arrives, and only once.
  assert.ok(DECISIONS.length > 1000);
  assert.deepEqual(await s.carryDecisions(admin, ID.ADMIN, DECISIONS), { ok: true, done: DECISIONS.length });
  assert.equal(await approvedCount(db), DECISIONS.filter((d) => d.decision === "approved").length);
  assert.deepEqual(await s.carryDecisions(admin, ID.ADMIN, DECISIONS), { ok: true, done: 0 });
});

describe("what the starter button adds", () => {
  const grades = (items: StarterQuestion[]) => items.reduce<Record<string, number>>((n, q) => ({ ...n, [q.grade]: (n[q.grade] ?? 0) + 1 }), {});

  test("the live site gets only questions approved on the practice site; the practice site gets them all", () => {
    const approved = DECISIONS.filter((d) => d.decision === "approved").map((d) => d.key).sort();
    for (const place of ["production", "development", undefined]) assert.deepEqual(startersToAdd(place).map((q) => q.key).sort(), approved);
    assert.equal(startersToAdd("preview").length, all.length);
    const live = grades(startersToAdd("production"));
    assert.equal(live.G11, 278);
    assert.equal(live.G12, 278);
    const every = grades(all);
    for (const g of ["PP1", "PP2", "G1", "G2", "G3", "G4", "G5", "G6", "G7", "G8", "G9", "G10"]) assert.equal(live[g], every[g], g);
  });

  test("the Grade 11 questions held back for an expert, or because KICD does not name their topic, are not among them", () => {
    const live = new Set(startersToAdd("production").map((q) => q.key));
    const held = all.filter((q) => q.grade === "G11" && !live.has(q.key)).map((q) => q.key);
    assert.equal(held.length, 10);
    for (const k of ["g11-kiswahili-aina-za-maneno-2", "g11-islamic-religious-education-islamic-finance-and-waqf-1", "g11-islamic-religious-education-islamic-finance-and-waqf-4", "g11-english-relative-adverbial-and-noun-clauses-1"]) assert.ok(held.includes(k), k);
  });

  test("the 10 Grade 12 questions held back are not among them", () => {
    const live = new Set(startersToAdd("production").map((q) => q.key));
    const held = all.filter((q) => q.grade === "G12" && !live.has(q.key)).map((q) => q.key).sort();
    assert.deepEqual(held, [
      "g12-christian-religious-education-letters-of-james-and-1-peter-3",
      "g12-core-mathematics-binomial-expansion-4",
      "g12-islamic-religious-education-fabricated-and-selected-hadith-3",
      "g12-islamic-religious-education-inheritance-and-bequests-2",
      "g12-islamic-religious-education-inheritance-and-bequests-4",
      "g12-islamic-religious-education-rah-n-takaful-and-settling-disagreements-4",
      "g12-islamic-religious-education-tafsir-and-surah-yusuf-4",
      "g12-kiswahili-ngeli-za-nomino-4",
      "g12-kiswahili-virai-na-vishazi-1",
      "g12-kiswahili-viwakilishi-viunganishi-vihusishi-na-vihisishi-2",
    ]);
  });

  test("on a site that already has the first 1,646, only the 278 of Grade 12 are added, and nothing old changes", async () => {
    const items = startersToAdd("production");
    const added = items.filter((q) => q.grade === "G12").map((q) => q.key);
    const old = items.filter((q) => !added.includes(q.key));
    assert.equal(old.length, 1646);
    const { db, admin } = await site(old);
    assert.deepEqual(await s.carryDecisions(admin, ID.ADMIN, DECISIONS), { ok: true, done: old.length });
    const before = async () => (await db.query("select * from revision_questions where seed_key <> all($1) order by id", [added])).rows;
    const was = await before();
    assert.deepEqual(await s.importQuestions(admin, ID.ADMIN, items), { ok: true, added: 278, skipped: old.length });
    assert.equal(await approvedCount(db), old.length);
    assert.deepEqual(await s.carryDecisions(admin, ID.ADMIN, DECISIONS), { ok: true, done: 278 });
    assert.equal(await approvedCount(db), items.length);
    assert.equal((await db.query<{ n: number }>("select count(*)::int n from revision_questions where status <> 'approved'")).rows[0].n, 0);
    assert.deepEqual(await before(), was);
    assert.deepEqual(await s.importQuestions(admin, ID.ADMIN, items), { ok: true, added: 0, skipped: items.length });
  });
});
