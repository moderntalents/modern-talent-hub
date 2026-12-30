// Automatic approval of revision questions, beside manual approval: migration 0040 with the real service code.

import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb } from "./helpers/db";
import { seedWorld, ID } from "./helpers/seed";
import { fakeAdmin } from "./helpers/fake-admin";
import { autoApprove, qualityProblems, sumOf } from "@/lib/revision/auto";
import { starterQuestions } from "@/lib/revision/starter";
import * as s from "@/lib/revision/service";
import type { AiCheck, ManagedQuestion, QuestionData } from "@/lib/revision/rules";

const { ADMIN, T1, T4, S1, SUBJECT } = ID;
const opts = (...texts: string[]) => texts.map((text, i) => ({ text, correct: i === 0 }));
const mcq = (prompt: string, options = opts("12", "11", "13", "10"), more: Partial<QuestionData> = {}): QuestionData =>
  ({ kind: "multiple_choice", difficulty: "easy", prompt, explanation: "Count on from the first number.", marks: 1, options, ...more });
const ok = <T extends object>(r: s.Result<T>): { ok: true } & T => { assert.ok(r.ok, r.ok ? "" : r.message); return r as { ok: true } & T; };

describe("the quality checks", () => {
  test("find nothing wrong with the 684 questions people approved, apart from what they are meant to notice", () => {
    const odd = starterQuestions().map((q) => [q.key, ...qualityProblems(q)]).filter((x) => x.length > 1);
    assert.deepEqual(odd, [["g5-english-conjunctions-and-punctuation-2", "options"]]); // its answers differ only in punctuation: worth a look
  });
  test("say what is wrong", () => {
    const has = (q: QuestionData, reason: string) => assert.ok(qualityProblems(q).includes(reason as never), `${reason}: ${q.prompt} ${qualityProblems(q)}`);
    assert.deepEqual(qualityProblems(mcq("What is 7 + 5?")), []);
    has(mcq("What is 7 + 6?"), "wrong_answer");
    has({ ...mcq("Work out: $3 \\times 4$ = ____", []), prompt: "3 × 4 = ____", kind: "fill_blank", options: [], accepted: ["11"] }, "wrong_answer");
    has(mcq("Which one is a mammal?", opts("Cow", "cow ", "Hen", "Fish")), "options");
    has(mcq("Lorem ipsum, which one is it?"), "incomplete");
    has(mcq("What is $7 + 5?"), "layout");
    has(mcq("Which number do you get? Call 0712 345 678 for help"), "flagged");
    has(mcq("Which number do you get? See www.example.com"), "flagged");
    has(mcq("Look at the picture. How many cows are there?"), "missing_picture");
    has(mcq("How many cows are there?", undefined, { figure: { type: "image", path: "00000000-0000-4000-8000-000000000001.png", alt: "Cows" } }), "picture");
    has({ ...mcq("The capital of Kenya is what?"), kind: "fill_blank", options: [], accepted: ["Nairobi"] }, "incomplete");
    const written = (model_answer: string | null): QuestionData => ({ kind: "short_answer", difficulty: "easy", prompt: "Why do plants need sunlight?", explanation: "Leaves use light to make food.", marks: 1, model_answer, points: [{ text: "To make food", keywords: ["food"], marks: 1 }] });
    assert.deepEqual(qualityProblems(written("They use it to make food.")), []);
    has(written("They like warm days."), "marking");
    has(written(null), "incomplete");
  });
  test("work out sums, and leave everything else alone", () => {
    for (const [t, v] of [["4,506 + 2,738", 7244], ["3 × (4 + 5)", 27], ["10 − 4 ÷ 2", 8], ["0.5 x 4", 2]] as const) assert.equal(sumOf(t), v, t);
    for (const t of ["12", "7 + x", "half of 10", "3 +", "", "1/0"]) assert.equal(sumOf(t), null, t);
  });
});

describe("the switch", () => {
  let db: PGlite, admin: s.Admin, topic: string, shapes: string;
  const save = async (data: QuestionData, actor: string = T1, id: string | null = null, version: number | null = null, topicId = topic) => ok(await s.saveQuestion(admin, actor, { id, version, topicId, data })).id;
  const get = async (id: string) => (await s.getQuestion(admin, ADMIN, id)) as ManagedQuestion;
  const state = async (id: string) => { const q = await get(id); return [q.status, ...(q.auto?.reasons ?? [])]; };
  const mode = async (m: "manual" | "automatic") => ok(await s.setApprovalMode(admin, ADMIN, m));
  const review = async (id: string, action: s.ReviewAction) => ok(await s.reviewQuestions(admin, ADMIN, [{ id, version: (await get(id)).version }], action, ""));
  const check = { ok: true, answer_correct: true, curriculum_fit: true, difficulty_fit: true, note: "Fine." };
  const ai = async (data: QuestionData, ai_check: AiCheck | null) => {
    assert.equal(ok(await s.importQuestions(admin, ADMIN, [{ ...data, topic_id: topic, ai_check }])).added, 1);
    return (await s.listQuestions(admin, ADMIN, { search: data.prompt }, 1, 0)).items[0].id;
  };
  before(async () => {
    db = await createTestDb();
    await seedWorld(db);
    admin = fakeAdmin(db) as unknown as s.Admin;
    const add = async (name: string, grade = "G6") => ok(await s.saveTopic(admin, ADMIN, { subjectId: SUBJECT, grade, strand: "Numbers", subStrand: "Whole", topic: name, outcomes: [] })).id;
    topic = await add("Adding");
    shapes = await add("Shapes", "G5");
    ok(await s.setEditor(admin, ADMIN, T1, true));
  });

  test("starts on manual, and then nothing is approved by itself", async () => {
    assert.equal((await s.getApprovalSettings(admin, ADMIN))?.mode, "manual");
    const id = await save(mcq("Which number comes after eleven?"));
    assert.deepEqual(await autoApprove(admin, T1, [id]), { approved: 0, held: 0 });
    assert.deepEqual(await autoApprove(admin, ADMIN, null, true), { approved: 0, held: 0 });
    assert.deepEqual(await state(id), ["in_review"]);
    // Asking the database directly doesn't get round the switch.
    assert.deepEqual(await s.call(admin, "revision_auto_decide", { p_actor: ADMIN, p_items: [{ id, version: 1, reasons: [] }] }), { approved: 0, held: 0 });
    await review(id, "approve"); // manual approval, as before
    assert.equal((await get(id)).status, "approved");
  });

  test("only an administrator can switch, and it is on record who did", async () => {
    for (const who of [T1, T4, S1]) assert.equal((await s.setApprovalMode(admin, who, "automatic")).ok, false);
    assert.equal((await s.setApprovalMode(admin, ADMIN, "off" as never)).ok, false);
    await assert.rejects(s.getApprovalSettings(admin, S1), /not_allowed/);
    await assert.rejects(s.call(admin, "revision_auto_decide", { p_actor: S1, p_items: [] }), /not_allowed/);
    await mode("automatic");
    const now = await s.getApprovalSettings(admin, ADMIN);
    assert.ok(now?.mode === "automatic" && now.at && now.by);
  });

  test("a sound question is published at once, and the record says it was automatic", async () => {
    const id = await save(mcq("What is 7 + 5?"));
    assert.deepEqual(await autoApprove(admin, T1, [id]), { approved: 1, held: 0 });
    const q = await get(id);
    assert.deepEqual([q.status, q.auto?.result, q.history?.[0].action, q.history?.[0].by], ["approved", "approved", "auto_approve", null]);
    assert.deepEqual((await s.listQuestions(admin, ADMIN, { status: "auto_approved" }, 10, 0)).items.map((x) => x.id), [id]);
    assert.equal((await s.getApprovalSettings(admin, ADMIN))?.approved, 1);
    // An edit is checked again, and a bad one stops being used.
    await save(mcq("What is 7 + 5?", opts("13", "11", "12", "10")), T1, id, 1);
    await autoApprove(admin, T1, [id]);
    assert.deepEqual(await state(id), ["in_review", "wrong_answer"]);
  });

  test("a repeat, or a near repeat, waits for a person", async () => {
    const first = await save(mcq("Which animal gives us wool for warm clothes?", opts("Sheep", "Cow", "Hen", "Bee")));
    await autoApprove(admin, T1, [first]);
    assert.deepEqual(await state(first), ["approved"]);
    const near = await save(mcq("Which animal gives us wool for our warm clothes?", opts("Sheep", "Cat", "Dog", "Fish")));
    const same = await save(mcq("Which animal gives us WOOL for warm clothes?", opts("Sheep", "Cow", "Hen", "Bee")), T1, null, null, shapes); // another grade
    assert.deepEqual(await autoApprove(admin, T1, [near, same]), { approved: 0, held: 2 });
    assert.deepEqual([await state(near), await state(same)], [["in_review", "similar"], ["in_review", "duplicate"]]);
    // Two new ones like each other: neither slips through.
    const two = [await save(mcq("Which bird cannot fly but runs very fast?", opts("Ostrich", "Crow", "Kite", "Dove"))), await save(mcq("Which big bird cannot fly but runs very fast?", opts("Ostrich", "Hawk", "Owl", "Duck")))];
    assert.deepEqual(await autoApprove(admin, T1, two), { approved: 0, held: 2 });
  });

  test("AI-written questions need a passed second check; official ones always need a person", async () => {
    const passed = await ai(mcq("Which planet do we live on?", opts("Earth", "Mars", "Venus", "Saturn")), check);
    const doubted = await ai(mcq("Which gas do people breathe in to live?", opts("Oxygen", "Helium", "Neon", "Argon")), { ...check, ok: false, answer_correct: false });
    const unchecked = await ai(mcq("Which ocean touches the coast of Kenya?", opts("Indian", "Atlantic", "Arctic", "Southern")), null);
    const official = await save(mcq("Which month comes just before March?", opts("February", "April", "May", "June"), { origin: "official", source_note: "Letter of permission" }), ADMIN);
    await autoApprove(admin, ADMIN, null);
    assert.deepEqual([await state(passed), await state(doubted), await state(unchecked), await state(official)],
      [["approved"], ["in_review", "ai_doubt"], ["in_review", "not_checked"], ["in_review", "official"]]);
    await save({ ...mcq("Which planet do we all live on?", opts("Earth", "Mars", "Venus", "Saturn")) }, ADMIN, passed, 1); // an edit undoes the second check
    await autoApprove(admin, ADMIN, [passed]);
    assert.deepEqual(await state(passed), ["in_review", "not_checked"]);
    await review(unchecked, "approve"); // a person can still approve what was held
    assert.equal((await get(unchecked)).status, "approved");
  });

  test("what a person decided is never undone", async () => {
    const make = async (word: string, ...options: string[]) => save(mcq(`Name the tool used for ${word}.`, opts(...options)));
    const rejected = await make("digging hard dry ground", "Jembe", "Cup", "Pen", "Hat");
    const retired = await make("cutting cloth neatly", "Scissors", "Spoon", "Rope", "Ball");
    await review(rejected, "reject");
    await review(retired, "approve");
    await review(retired, "retire");
    await autoApprove(admin, ADMIN, null, true);
    assert.deepEqual([(await get(rejected)).status, (await get(retired)).status], ["rejected", "retired"]);
    await review(retired, "reopen");
    await save(mcq("Name one tool used for digging hard dry ground at home.", opts("Jembe", "Cup", "Pen", "Hat")), T1, rejected, 1);
    await autoApprove(admin, ADMIN, null, true);
    assert.deepEqual([await state(rejected), await state(retired)], [["in_review", "person_decided"], ["in_review", "person_decided"]]);
  });

  test("a question changed while it was being checked is left alone", async () => {
    const id = await save(mcq("How many days are there in one week?", opts("Seven", "Six", "Five", "Eight")));
    await save(mcq("How many days are there in one week?", opts("Six", "Seven", "Five", "Eight")), T1, id, 1);
    assert.deepEqual(await s.call(admin, "revision_auto_decide", { p_actor: T1, p_items: [{ id, version: 1, reasons: [] }] }), { approved: 0, held: 0 });
    assert.equal((await get(id)).status, "in_review");
  });

  test("back on manual, everything approved stays and new questions wait again", async () => {
    const count = async () => (await s.listQuestions(admin, ADMIN, { status: "approved" }, 1, 0)).total;
    const before = await count();
    await mode("manual");
    const id = await save(mcq("Which season brings heavy rain in April?", opts("Long rains", "Harmattan", "Winter", "Autumn")));
    await autoApprove(admin, T1, [id]);
    assert.deepEqual([await state(id), await count()], [["in_review"], before]);
  });

  test("deleting an administrator's account, and undoing the migration, lose no question or approval", async () => {
    await mode("automatic");
    await s.removeUserRevision(admin, ADMIN);
    assert.equal((await s.getApprovalSettings(admin, T1))?.by, null);
    const all = async () => (await db.query("select id, status, prompt, version from revision_questions order by id")).rows;
    const before = await all();
    await db.exec(readFileSync("supabase/rollback/0040_revision_automatic_approval_rollback.sql", "utf8"));
    assert.deepEqual(await all(), before);
    // The website keeps working on a database without 0040, on manual. Supabase answers PGRST202 for a missing function.
    const real = admin as unknown as { rpc(fn: string, a: object): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }> };
    const old = { rpc: async (fn: string, a: object) => { const r = await real.rpc(fn, a); return r.error && /does not exist/.test(r.error.message) ? { data: null, error: { ...r.error, code: "PGRST202" } } : r; } } as unknown as s.Admin;
    assert.equal(await s.getApprovalSettings(old, T1), null);
    const id = await save(mcq("Which day comes straight after Friday?", opts("Saturday", "Sunday", "Monday", "Tuesday")));
    assert.deepEqual(await autoApprove(old, T1, [id]), { approved: 0, held: 0 });
    assert.equal((await get(id)).status, "in_review");
    await db.exec(readFileSync("supabase/migrations/0040_revision_automatic_approval.sql", "utf8")); // and it can be put back
  });
});
