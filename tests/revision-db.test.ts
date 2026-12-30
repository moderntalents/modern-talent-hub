// The Revision & Practice Centre against a real Postgres: who may do what, taking and marking a test, and what
// each person can see. Migration 0038 with the real service code.

import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, readMigration, rejects } from "./helpers/db";
import { seedWorld, ID } from "./helpers/seed";
import { fakeAdmin } from "./helpers/fake-admin";
import * as s from "@/lib/revision/service";
import type { Attempt, QuestionData } from "@/lib/revision/rules";

let db: PGlite;
let admin: s.Admin;
const { ADMIN, T1, T2, T3, T4, S1, S2, S3, S7, SUBJECT } = ID;
const G = "G6";
let topicA: string;
let topicB: string;

const mcq = (n: string | number, extra: Partial<QuestionData> = {}): QuestionData => ({
  kind: "multiple_choice", difficulty: "easy", prompt: `Question ${n}?`, explanation: "Because it is so.", marks: 1,
  options: ["right", "wrong a", "wrong b", "wrong c"].map((t, i) => ({ text: `${t} ${n}`, correct: i === 0 })), ...extra,
});
const long: QuestionData = {
  kind: "long_answer", difficulty: "advanced", prompt: "Explain the water cycle.", explanation: "Water goes round.", marks: 3,
  points: [{ text: "Water evaporates", keywords: ["evaporat*"], marks: 2 }, { text: "It rains", keywords: ["rain*"], marks: 1 }], model_answer: "Water evaporates, then it rains.",
};
const ok = <T extends object>(r: s.Result<T>): { ok: true } & T => {
  assert.ok(r.ok, r.ok ? "" : r.message);
  return r as { ok: true } & T;
};
const refused = (r: s.Result<object>, reason: string) => assert.deepEqual([r.ok, !r.ok && r.reason], [false, reason]);
const version = async (id: string) => (await db.query<{ version: number }>("select version from revision_questions where id = $1", [id])).rows[0].version;
const add = async (actor: string, topicId: string, data: QuestionData) => ok(await s.saveQuestion(admin, actor, { id: null, version: null, topicId, data })).id;
const review = async (actor: string, id: string, action: s.ReviewAction) => s.reviewQuestions(admin, actor, [{ id, version: await version(id) }], action, "");
const start = async (student: string, input: Partial<s.StartInput> = {}) => s.startAttempt(admin, student, { requestId: randomUUID(), mode: "quick", grade: G, subjectId: SUBJECT, ...input });
const open = async (student: string, id: string) => (await s.getAttempt(admin, student, id)) as Attempt;
/** The right option, read straight from the database: the student is never given it. */
const rightOption = async (attempt: string, position: number) =>
  (await db.query<{ o: string }>("select answer_key ->> 'option' as o from revision_attempt_items where attempt_id = $1 and position = $2", [attempt, position])).rows[0].o;

before(async () => {
  db = await createTestDb();
  await seedWorld(db);
  await db.exec(`update student_profiles set grade = 'Grade 6'`);
  admin = fakeAdmin(db) as unknown as s.Admin;
  topicA = ok(await s.saveTopic(admin, ADMIN, { subjectId: SUBJECT, grade: G, strand: "Numbers", subStrand: "Whole numbers", topic: "Place value", outcomes: ["Read numbers"] })).id;
  topicB = ok(await s.saveTopic(admin, ADMIN, { subjectId: SUBJECT, grade: G, strand: "Numbers", subStrand: "Fractions", topic: "Adding fractions", outcomes: [] })).id;
});

describe("access", () => {
  test("a browser can't read or change any table, or run any function, whoever is signed in", async () => {
    const tables = (await db.query<{ t: string }>("select relname t from pg_class where relkind='r' and relnamespace='public'::regnamespace and relname like 'revision\\_%'")).rows;
    assert.equal(tables.length, 17);
    for (const actor of ["anon" as const, { id: S1 }, { id: T1 }, { id: ADMIN }]) {
      for (const { t } of tables) {
        assert.ok(await rejects(db, actor, `select * from ${t}`), `${t} read`);
        assert.ok(await rejects(db, actor, `insert into ${t} default values`), `${t} write`);
      }
    }
    const open = await db.query(`select p.proname from pg_proc p where p.pronamespace='public'::regnamespace
      and (p.proname like 'revision\\_%' or p.proname like '\\_revision\\_%' or p.proname='delete_user_revision')
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`);
    assert.deepEqual(open.rows, []);
  });

  test("students, unapproved teachers and teachers without question access can't manage questions", async () => {
    for (const who of [S1, T3, T1]) {
      refused(await s.saveQuestion(admin, who, { id: null, version: null, topicId: topicA, data: mcq("x") }), "not_allowed");
      refused(await s.saveTopic(admin, who, { subjectId: SUBJECT, grade: G, strand: "a", subStrand: "b", topic: "c", outcomes: [] }), "not_allowed");
      refused(await s.importQuestions(admin, who, []).then(() => s.importQuestions(admin, who, [{}])), "not_allowed");
      await assert.rejects(s.listQuestions(admin, who, {}, 10, 0), /not_allowed/);
    }
    refused(await s.setEditor(admin, T1, T1, true), "not_allowed");
    refused(await s.setEditor(admin, ADMIN, T3, true), "not_teacher");
    refused(await s.setEditor(admin, ADMIN, S1, true), "not_teacher");
  });
});

describe("the question bank", () => {
  test("only an administrator can approve an AI-written question, and it stays AI-written after an edit", async () => {
    ok(await s.setEditor(admin, ADMIN, T1, true));
    ok(await s.setEditor(admin, ADMIN, T4, true));
    const item = { ...mcq("ai"), key: "t-ai-1", subject: "Mathematics", grade: G, strand: "Numbers", sub_strand: "Whole numbers", topic: "Place value" };
    assert.deepEqual(ok(await s.importQuestions(admin, ADMIN, [item])), { ok: true, added: 1, skipped: 0 });
    assert.deepEqual(ok(await s.importQuestions(admin, ADMIN, [item])), { ok: true, added: 0, skipped: 1 });
    refused(await s.importQuestions(admin, T1, [item]), "not_allowed");
    const { items } = await s.listQuestions(admin, T1, { origin: "ai" }, 10, 0);
    assert.equal(items[0].status, "in_review");
    const id = items[0].id;
    refused(await review(T1, id, "approve"), "admin_only");
    ok(await s.saveQuestion(admin, T1, { id, version: 1, topicId: topicA, data: mcq("ai edited") }));
    assert.equal((await s.getQuestion(admin, T1, id))!.origin, "ai");
    refused(await review(T1, id, "approve"), "admin_only");
    const { id: other } = (await s.importQuestions(admin, ADMIN, [{ ...item, ...mcq("ai 2"), key: "t-ai-2" }]), (await db.query<{ id: string }>("select id from revision_questions where seed_key = 't-ai-2'")).rows[0]);
    refused(await s.reviewQuestions(admin, ADMIN, [{ id, version: await version(id) }, { id: other, version: 1 }], "approve", ""), "one_at_a_time");
    assert.equal((await s.getQuestion(admin, ADMIN, id))!.status, "in_review");
    ok(await s.reviewQuestions(admin, ADMIN, [{ id: other, version: 1 }], "reject", "test"));
    ok(await review(ADMIN, id, "approve"));
    ok(await review(ADMIN, id, "retire"));
  });

  test("a teacher's question needs someone else's approval, and an edit takes it back to review", async () => {
    const id = await add(T1, topicA, mcq("t1"));
    refused(await review(T1, id, "approve"), "own_question");
    ok(await review(T4, id, "approve"));
    refused(await s.saveQuestion(admin, T1, { id, version: 9, topicId: topicA, data: mcq("t1") }), "changed");
    ok(await s.saveQuestion(admin, T1, { id, version: 1, topicId: topicA, data: mcq("t1 changed") }));
    const q = (await s.getQuestion(admin, T1, id))!;
    assert.deepEqual([q.status, q.version, q.history!.map((h) => h.action)], ["in_review", 2, ["edited", "approve", "created"]]);
    // Approving what the reviewer saw before the edit is refused.
    refused(await s.reviewQuestions(admin, ADMIN, [{ id, version: 1 }], "approve", ""), "changed");
    ok(await review(ADMIN, id, "reject"));
  });

  test("official questions need an administrator and a note of the permission", async () => {
    const official = mcq("off", { origin: "official", source_note: "Paper X, used with permission" });
    refused(await s.saveQuestion(admin, T1, { id: null, version: null, topicId: topicA, data: official }), "admin_only");
    refused(await s.saveQuestion(admin, ADMIN, { id: null, version: null, topicId: topicA, data: { ...official, source_note: " " } }), "permission_needed");
    ok(await review(ADMIN, await add(ADMIN, topicA, official), "retire"));
  });

  test("incomplete questions and duplicates are refused", async () => {
    const save = (data: QuestionData) => s.saveQuestion(admin, ADMIN, { id: null, version: null, topicId: topicA, data });
    refused(await save(mcq("bad", { options: mcq("bad").options!.slice(0, 3) })), "option_count");
    refused(await save(mcq("bad", { options: mcq("bad").options!.map((o) => ({ ...o, correct: true })) })), "one_correct");
    refused(await save(mcq("bad", { options: mcq("bad").options!.map((o, i) => ({ text: i ? "same" : "x", correct: !i })) })), "option_text");
    refused(await save({ ...mcq("bad"), kind: "fill_blank", accepted: [] }), "no_answer");
    refused(await save({ ...long, points: [] }), "marking_points");
    refused(await save({ ...long, marks: 4 }), "marks_total");
    refused(await save(mcq("t1 changed")), "duplicate");
    refused(await s.saveTopic(admin, ADMIN, { subjectId: SUBJECT, grade: "G8", strand: "a", subStrand: "b", topic: "c", outcomes: [] }), "grade_mismatch");
  });
});

describe("taking a test", () => {
  test("only approved questions are used, and an empty choice says so", async () => {
    refused(await start(S1), "no_questions");
    assert.equal((await db.query("select 1 from revision_attempts")).rows.length, 0);
    await add(ADMIN, topicA, mcq("waiting"));
    refused(await start(S1), "no_questions");
    for (let i = 1; i <= 6; i++) for (const t of [topicA, topicB]) ok(await review(ADMIN, await add(ADMIN, t, mcq(`${i}-${t}`)), "approve"));
    ok(await review(ADMIN, await add(ADMIN, topicA, long), "approve"));
    const list = await s.getTopics(admin, S1, G);
    assert.deepEqual(list.map((t) => [t.name, Number(t.questions)]), [["Place value", 7], ["Adding fractions", 6]]);
    assert.equal(Number((await s.getCatalogue(admin, G)).find((c) => c.id === SUBJECT)!.questions), 13);
  });

  test("people who may not use the app can't start; nobody can open someone else's test", async () => {
    for (const who of [S3, T1, ADMIN]) refused(await start(who), "not_allowed");
    const { id } = ok(await start(S1));
    await assert.rejects(s.getAttempt(admin, T2, id), /not_allowed/);
    assert.equal(await s.getAttempt(admin, S7, id), null);
    refused(await s.saveAnswer(admin, S7, id, 1, null), "not_found");
    refused(await s.submitAttempt(admin, S7, id), "not_found");
  });

  test("the answers are never handed over before the test is submitted", async () => {
    const { id } = ok(await start(S1, { mode: "exam" }));
    const view = await open(S1, id);
    assert.equal(view.question_count, 13);
    assert.ok(view.deadline_at);
    assert.doesNotMatch(JSON.stringify(view), /answer_key|is_correct|"correct"|explanation|common_mistake|keywords|accepted|evaporat|Because it is so/);
    assert.equal(view.items.at(-1)!.question.kind, "long_answer"); // written questions come last in an exam
  });

  test("a double tap on Start gives one test; answers can be changed; submitting twice keeps one result", async () => {
    const requestId = randomUUID();
    const a = ok(await start(S1, { requestId, count: 5 }));
    assert.equal(ok(await start(S1, { requestId, count: 5 })).id, a.id);
    const t = await open(S1, a.id);
    assert.equal(new Set(t.items.map((i) => i.question.topic)).size, 2); // spread over topics
    const wrong = async (p: number) => t.items[p - 1].question.options!.map((o) => o.id).filter(Boolean).find((o) => o !== right[p])!;
    const right: Record<number, string> = {};
    for (let p = 1; p <= 5; p++) right[p] = await rightOption(a.id, p);
    ok(await s.saveAnswer(admin, S1, a.id, 1, { option: await wrong(1) }));
    ok(await s.saveAnswer(admin, S1, a.id, 1, { option: right[1] }));
    ok(await s.saveAnswer(admin, S1, a.id, 2, { option: right[2] }));
    ok(await s.saveAnswer(admin, S1, a.id, 3, { option: await wrong(3) }));
    ok(await s.saveAnswer(admin, S1, a.id, 4, { option: right[4] }));
    ok(await s.saveAnswer(admin, S1, a.id, 4, null)); // cleared again
    refused(await s.saveAnswer(admin, S1, a.id, 5, { option: randomUUID() }), "bad_answer");
    await Promise.all([s.submitAttempt(admin, S1, a.id), s.submitAttempt(admin, S1, a.id)]).then((r) => r.forEach(ok));
    ok(await s.submitAttempt(admin, S1, a.id));
    refused(await s.saveAnswer(admin, S1, a.id, 5, { option: right[5] }), "already_submitted");
    const done = await open(S1, a.id);
    assert.deepEqual([done.status, Number(done.marks_obtained), done.total_marks, done.correct_count, done.incorrect_count, done.unanswered_count], ["submitted", 2, 5, 2, 1, 2]);
    assert.equal(done.items[0].answer_key!.explanation, "Because it is so.");
    assert.equal((await s.getMyResults(admin, S1, 10, 0)).length, 1);
    assert.equal((await s.getMyResults(admin, S7, 10, 0)).length, 0);
  });

  test("when time runs out, answers are refused and the test is finished with what was saved", async () => {
    const { id } = ok(await start(S7, { mode: "timed", count: 5, difficulty: "easy" }));
    ok(await s.saveAnswer(admin, S7, id, 1, { option: await rightOption(id, 1) }));
    await db.query("update revision_attempts set started_at = now() - interval '20 min', deadline_at = now() - interval '10 min' where id = $1", [id]);
    refused(await s.saveAnswer(admin, S7, id, 2, { option: await rightOption(id, 2) }), "time_up");
    const progress = await s.getMyProgress(admin, S7); // coming back later finishes it
    assert.deepEqual([Number(progress.tests), progress.unfinished.length], [1, 0]);
    const done = await open(S7, id);
    assert.deepEqual([done.auto_submitted, done.seconds_taken, Number(done.marks_obtained)], [true, 600, 1]);
  });

  test("editing a question later doesn't change a finished test", async () => {
    const before = await open(S7, (await s.getMyResults(admin, S7, 1, 0))[0].id);
    const q = (await db.query<{ id: string }>("select question_id id from revision_attempt_items where attempt_id = $1 and position = 1", [before.id])).rows[0].id;
    ok(await s.saveQuestion(admin, ADMIN, { id: q, version: 1, topicId: topicA, data: mcq("rewritten") }));
    assert.deepEqual((await open(S7, before.id)).items, before.items);
    ok(await review(ADMIN, q, "approve"));
  });
});

describe("progress and Practise Again", () => {
  test("a weak topic is found, and Practise Again starts with it", async () => {
    // S2 gets everything in topic A right and everything in topic B wrong.
    for (const [topicId, right] of [[topicA, true], [topicB, false]] as const) {
      const { id } = ok(await start(S2, { mode: "topic", topicId, difficulty: "easy" }));
      const t = await open(S2, id);
      for (const i of t.items) {
        const key = await rightOption(id, i.position);
        ok(await s.saveAnswer(admin, S2, id, i.position, { option: right ? key : i.question.options!.find((o) => o.id !== key)!.id }));
      }
      ok(await s.submitAttempt(admin, S2, id));
    }
    const p = await s.getMyProgress(admin, S2);
    assert.deepEqual(p.topics.map((t) => [t.name, t.percent, t.level]), [["Adding fractions", 0, "revise"], ["Place value", 100, "mastered"]]);
    assert.deepEqual([p.average, Number(p.subjects[0].mastered)], [50, 1]);
    const again = ok(await start(S2, { mode: "weak", count: 5 }));
    assert.ok((await open(S2, again.id)).items.every((i) => i.question.topic === "Adding fractions"));
  });
});

describe("mixed tests and religious education", () => {
  const names = async (student: string, input: Partial<s.StartInput>) =>
    new Set((await open(student, ok(await start(student, { count: 50, ...input })).id)).items.map((i) => i.question.subject));
  let cre: string;
  let ire: string;
  let creTopic: string;
  before(async () => {
    await db.exec("insert into subjects (name, level) values ('Christian Religious Education','primary'),('Islamic Religious Education','primary') on conflict do nothing");
    const subject = async (name: string) => (await db.query<{ id: string }>("select id from subjects where name = $1 and level = 'primary'", [name])).rows[0].id;
    [cre, ire] = [await subject("Christian Religious Education"), await subject("Islamic Religious Education")];
    for (const subjectId of [cre, ire]) {
      const topic = ok(await s.saveTopic(admin, ADMIN, { subjectId, grade: G, strand: "Faith", subStrand: "Faith", topic: "Faith", outcomes: [] })).id;
      if (subjectId === cre) creTopic = topic;
      for (const n of [1, 2]) ok(await review(ADMIN, await add(ADMIN, topic, mcq(`${subjectId === cre ? "CRE" : "IRE"} ${n}`)), "approve"));
    }
  });
  test("a mixed test has neither CRE nor IRE", async () => {
    for (const mode of ["quick", "random", "weak"] as const) assert.ok(![...(await names(S2, { mode, subjectId: null }))].some((n) => /religious/i.test(n)), mode);
  });
  test("choosing the subject or one of its topics gives that subject only", async () => {
    assert.deepEqual([...(await names(S2, { subjectId: cre }))], ["Christian Religious Education"]);
    assert.deepEqual([...(await names(S2, { subjectId: ire }))], ["Islamic Religious Education"]);
    assert.deepEqual([...(await names(S2, { mode: "topic", subjectId: null, topicId: creTopic }))], ["Christian Religious Education"]);
  });
  test("Practise Again brings back only the religious subject the student has practised", async () => {
    const { id } = ok(await start(S2, { mode: "topic", topicId: creTopic }));
    for (const i of (await open(S2, id)).items) {
      const key = await rightOption(id, i.position);
      ok(await s.saveAnswer(admin, S2, id, i.position, { option: i.question.options!.find((o) => o.id !== key)!.id }));
    }
    ok(await s.submitAttempt(admin, S2, id));
    const again = await names(S2, { mode: "weak", subjectId: null });
    assert.ok(again.has("Christian Religious Education"));
    assert.ok(!again.has("Islamic Religious Education"));
  });
});

describe("papers", () => {
  test("a paper uses approved questions only, belongs to its author, and is seen once published", async () => {
    const { items } = await s.listQuestions(admin, T1, { status: "approved", topicId: topicB }, 3, 0);
    const paper = { id: null, title: "Term 1 mock", kind: "mock_exam", subjectId: SUBJECT, grade: G, minutes: 30, instructions: "", permission: "", questionIds: items.map((q) => q.id) };
    const waiting = (await s.listQuestions(admin, T1, { status: "in_review" }, 1, 0)).items[0].id;
    refused(await s.saveAssessment(admin, T1, { ...paper, questionIds: [waiting] }), "unapproved_questions");
    refused(await s.saveAssessment(admin, T1, { ...paper, kind: "past_paper", permission: "yes" }), "admin_only");
    refused(await s.saveAssessment(admin, ADMIN, { ...paper, kind: "past_paper" }), "permission_needed");
    refused(await s.saveAssessment(admin, T2, paper), "not_allowed");
    const { id } = ok(await s.saveAssessment(admin, T1, paper));
    refused(await start(S1, { mode: "assessment", assessmentId: id }), "not_found");
    refused(await s.publishAssessment(admin, T4, id, true), "not_allowed");
    ok(await s.publishAssessment(admin, T1, id, true));
    assert.deepEqual((await s.getPapers(admin, G)).map((p) => [p.title, Number(p.questions)]), [["Term 1 mock", 3]]);
    const t = await open(S1, ok(await start(S1, { mode: "assessment", assessmentId: id })).id);
    assert.deepEqual([t.title, t.question_count, !!t.deadline_at], ["Term 1 mock", 3, true]);
  });
});

describe("written answers and what teachers see", () => {
  let item: string;
  test("a long answer gets first marks at once and waits for a teacher", async () => {
    const { id } = ok(await start(S1, { mode: "topic", topicId: topicA, difficulty: "advanced" }));
    ok(await s.saveAnswer(admin, S1, id, 1, { text: "The sun makes water evaporate into the sky." }));
    ok(await s.submitAttempt(admin, S1, id));
    const done = await open(S1, id);
    assert.deepEqual([Number(done.marks_obtained), done.partial_count, done.review_count], [2, 1, 1]);
    assert.match(done.items[0].feedback!, /You covered: Water evaporates.*add: It rains/);
    item = done.items[0].id!;
  });

  test("the student's own coach and question managers can mark it; only the coach and admins see the name", async () => {
    assert.deepEqual((await s.getMarkingQueue(admin, T2)).map((r) => r.student_name), ["Student One"]); // S1 is enrolled with T2
    assert.deepEqual((await s.getMarkingQueue(admin, T1)).map((r) => r.student_name), [null]);
    assert.deepEqual((await s.getMarkingQueue(admin, ADMIN)).map((r) => r.student_name), ["Student One"]);
    ok(await s.setEditor(admin, ADMIN, T4, false));
    assert.deepEqual(await s.getMarkingQueue(admin, T4), []); // neither
    refused(await s.markWrittenAnswer(admin, T4, item, 3, ""), "not_found");
    await assert.rejects(s.getMarkingQueue(admin, S1), /not_allowed/);
    refused(await s.markWrittenAnswer(admin, S1, item, 3, ""), "not_found");
    refused(await s.markWrittenAnswer(admin, T2, item, 4, ""), "bad_marks");
    ok(await s.markWrittenAnswer(admin, T2, item, 3, "Well explained."));
    const latest = (await s.getMyResults(admin, S1, 1, 0))[0];
    assert.deepEqual([Number(latest.marks_obtained), latest.review_count], [3, 0]);
    const view = (await open(S1, latest.id)).items[0];
    assert.deepEqual([view.outcome, view.feedback, view.marked_by_teacher], ["correct", "Well explained.", true]);
  });

  test("a teacher sees only their own enrolled students' results", async () => {
    assert.deepEqual((await s.getStudents(admin, T2, 50, 0)).map((r) => r.id), [S1]);
    assert.deepEqual(await s.getStudents(admin, T1, 50, 0), []);
    assert.equal((await s.getStudents(admin, ADMIN, 50, 0)).length, 3);
    assert.equal((await s.getStudentReport(admin, T2, S1))!.name, "Student One");
    assert.equal(await s.getStudentReport(admin, T2, S2), null);
    assert.equal(await s.getStudentReport(admin, T1, S1), null);
    await db.exec(`update subscriptions set status = 'cancelled' where student_id = '${S1}'`);
    assert.equal(await s.getStudentReport(admin, T2, S1), null);
    assert.deepEqual(await s.getStudents(admin, T2, 50, 0), []);
  });

  test("difficult topics: totals without names, and nothing that points at one child", async () => {
    const forTeacher = await s.getInsights(admin, T2, G, null);
    const forAdmin = await s.getInsights(admin, ADMIN, G, null);
    assert.ok(forAdmin.topics.every((t) => t.percent !== null));
    for (const t of forTeacher.topics) assert.equal(t.percent === null, Number(t.students) < 3);
    assert.ok(forAdmin.questions.length > 0);
    assert.ok(forAdmin.questions.some((q) => q.wrong_choice?.startsWith("wrong")));
    assert.doesNotMatch(JSON.stringify(forTeacher), /Student (One|Two|Seven)|bbbbbbbb/);
    await assert.rejects(s.getInsights(admin, S1, G, null), /not_allowed/);
  });
});

describe("pictures nobody uses any more", () => {
  test("only old pictures that no question and no student's test shows are deleted", async () => {
    const path = () => `${randomUUID()}.png`;
    const [shown, replaced, orphan, fresh] = [path(), path(), path(), path()];
    const elsewhere = path();
    const place = (name: string, days: number, bucket = "revision-images") =>
      db.query("insert into storage.objects (bucket_id, name, created_at) values ($1, $2, now() - make_interval(days => $3))", [bucket, name, days]);
    for (const p of [shown, replaced, orphan]) await place(p, 30);
    await place(fresh, 6);
    await place(elsewhere, 30, "lesson-materials");
    const topic = ok(await s.saveTopic(admin, ADMIN, { subjectId: SUBJECT, grade: G, strand: "Pictures", subStrand: "Pictures", topic: "Pictures", outcomes: [] })).id;
    const data = (p: string) => mcq("picture", { figure: { type: "image", path: p, alt: "A cow" } });
    const id = await add(T1, topic, data(replaced));
    ok(await review(ADMIN, id, "approve"));
    const test = ok(await start(S1, { mode: "topic", topicId: topic })).id;
    ok(await s.saveQuestion(admin, T1, { id, version: await version(id), topicId: topic, data: data(shown) }));

    const removed: string[] = [];
    const client = { rpc: (admin as unknown as { rpc: unknown }).rpc, storage: { from: (b: string) => ({ remove: async (p: string[]) => { assert.equal(b, "revision-images"); removed.push(...p); return { error: null }; } }) } } as unknown as s.Admin;
    assert.equal(await s.removeUnusedPictures(client), 1);
    assert.deepEqual(removed, [orphan]); // the replaced picture is still in the student's test

    await db.query("delete from storage.objects where name = $1", [orphan]);
    await db.query("delete from revision_attempts where id = $1", [test]);
    assert.equal(await s.removeUnusedPictures(client), 1);
    assert.deepEqual(removed, [orphan, replaced]);
    await db.query("delete from storage.objects where name = $1", [replaced]);
    assert.equal(await s.removeUnusedPictures(client), 0);
  });
});

describe("deleting an account, and undoing the migration", () => {
  test("a student's tests and progress go; a teacher's questions stay without their name", async () => {
    await s.removeUserRevision(admin, S2);
    for (const t of ["revision_attempts", "revision_attempt_items", "revision_topic_progress"]) {
      assert.equal((await db.query(`select 1 from ${t} where student_id = '${S2}'`)).rows.length, 0, t);
    }
    await s.removeUserRevision(admin, T1);
    assert.equal((await db.query(`select 1 from revision_questions where created_by = '${T1}'`)).rows.length, 0);
    assert.ok((await s.getMyResults(admin, S1, 10, 0)).length > 0);
  });

  test("the undo script refuses while there are results, and otherwise removes everything", async () => {
    const { readFileSync } = await import("node:fs");
    await db.exec(readFileSync("supabase/rollback/0040_revision_automatic_approval_rollback.sql", "utf8")); // the later one first
    const undo = readFileSync("supabase/rollback/0038_revision_centre_rollback.sql", "utf8");
    await assert.rejects(db.exec(undo), /practice results/);
    await db.exec("rollback; delete from revision_attempts");
    await db.exec(undo);
    assert.equal((await db.query("select 1 from pg_class where relname like 'revision\\_%' and relkind = 'r'")).rows.length, 0);
    await db.exec(readMigration("0038_revision_centre.sql")); // and it can be put back
  });
});
