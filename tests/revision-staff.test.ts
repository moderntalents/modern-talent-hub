// What teachers and administrators do around a test: repeated questions, papers set for chosen students, and
// changing marks afterwards. Migration 0038 with the real service code.

import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb } from "./helpers/db";
import { seedWorld, ID } from "./helpers/seed";
import { fakeAdmin } from "./helpers/fake-admin";
import * as s from "@/lib/revision/service";
import { endOfDay, type Attempt, type QuestionData, type Response } from "@/lib/revision/rules";

let db: PGlite;
let admin: s.Admin;
const { ADMIN, T1, T2, T4, S1, S2, S3, S5, S7, SUBJECT } = ID;
const G = "G6";
let numbers: string;
let shapes: string;

const opts = (...texts: string[]) => texts.map((text, i) => ({ text, correct: i === 0 }));
const mcq = (prompt: string, options = opts("12", "11", "13", "10")): QuestionData => ({ kind: "multiple_choice", difficulty: "easy", prompt, explanation: "Because it is so.", marks: 1, options });
const ok = <T extends object>(r: s.Result<T>): { ok: true } & T => { assert.ok(r.ok, r.ok ? "" : r.message); return r as { ok: true } & T; };
const refused = (r: s.Result<object>, reason: string) => assert.deepEqual([r.ok, !r.ok && r.reason], [false, reason]);
const save = (data: QuestionData, topicId = numbers, id: string | null = null, version: number | null = null) => s.saveQuestion(admin, ADMIN, { id, version, topicId, data });
const approved = async (data: QuestionData) => {
  const { id } = ok(await save(data));
  ok(await s.reviewQuestions(admin, ADMIN, [{ id, version: 1 }], "approve", ""));
  return id;
};
const paper = async (actor: string, questionIds: string[], title = "End of term") =>
  ok(await s.saveAssessment(admin, actor, { id: null, title, kind: "mock_exam", subjectId: SUBJECT, grade: G, minutes: 30, instructions: "", permission: "", questionIds })).id;
const startPaper = (student: string, assessmentId: string) => s.startAttempt(admin, student, { requestId: randomUUID(), mode: "assessment", assessmentId });
const later = "2099-01-31";

before(async () => {
  db = await createTestDb();
  await seedWorld(db);
  await db.exec("update student_profiles set grade = 'Grade 6'");
  admin = fakeAdmin(db) as unknown as s.Admin;
  const topic = async (name: string) => ok(await s.saveTopic(admin, ADMIN, { subjectId: SUBJECT, grade: G, strand: "Numbers", subStrand: "Whole numbers", topic: name, outcomes: [] })).id;
  numbers = await topic("Numbers");
  shapes = await topic("Shapes");
  for (const t of [T1, T2]) ok(await s.setEditor(admin, ADMIN, t, true));
});

describe("repeated questions", () => {
  test("the same question is refused however it is typed, in any topic of the subject and grade", async () => {
    const { id } = ok(await save(mcq("What is 7 + 5?")));
    for (const again of [mcq("What is 7 + 5?"), mcq("WHAT IS 7 + 5"), mcq("  What  is 7 + 5 ? "), { ...mcq("What is 7 + 5?"), options: opts("12", "11", "13", "10").reverse(), difficulty: "advanced" as const }]) {
      refused(await save(again), "duplicate");
      refused(await save(again, shapes), "duplicate");
    }
    ok(await save(mcq("What is 7 + 5?"), numbers, id, 1)); // saving a question again is not a repeat of itself
    const blank = (accepted: string[]): QuestionData => ({ kind: "fill_blank", difficulty: "easy", prompt: "The capital of Kenya is ____.", explanation: "It is Nairobi.", marks: 1, accepted });
    ok(await save(blank(["Nairobi", "Nairobi city"])));
    refused(await save(blank(["nairobi city", "Nairobi", "nairobi"])), "duplicate");
  });

  test("questions that only look alike are allowed", async () => {
    for (const p of ["What is 7 - 5?", "What is 7 x 5?", "What is 75?"]) ok(await save(mcq(p)));
    ok(await save({ ...mcq("What is 7 + 5?"), options: opts("11", "12", "13", "10") })); // another answer marked right: the reviewer decides
  });

  test("a reviewer is warned about a near repeat, and not about questions that share a reading passage", async () => {
    const a = ok(await save(mcq("Which animal gives us wool for warm clothes?", opts("Sheep", "Cow", "Hen", "Bee")))).id;
    const b = ok(await save(mcq("Which animal gives us wool for warm clothes?", opts("Sheep", "Cat", "Dog", "Fish")), shapes)).id;
    const passage = 'Read: "Kendi counted her goats every evening and one evening there were nine instead of ten, so she took her torch."';
    const c = ok(await save(mcq(`${passage} How many goats were missing?`, opts("One", "Nine", "Ten", "Two")))).id;
    ok(await save(mcq(`${passage} What did she carry?`, opts("A torch", "A stick", "A rope", "A bag"))));
    assert.deepEqual((await s.getSimilar(admin, T1, [a, b, c])).map((x) => [x.for, x.id]).sort(), [[a, b], [b, a]].sort());
    await assert.rejects(s.getSimilar(admin, S1, [a]), /not_allowed/);
    await assert.rejects(s.getSimilar(admin, T4, [a]), /not_allowed/); // no question access
  });
});

describe("setting a paper for chosen students", () => {
  let exam: string;
  let q: string;
  before(async () => {
    q = await approved(mcq("How many months are in a year?"));
    exam = await paper(T2, [q]);
  });

  test("a teacher can choose only students enrolled with them, and only with a paper they may use", async () => {
    for (const other of [S2, S5, S7]) refused(await s.assignPaper(admin, T2, exam, [S1, other], null), "not_your_student");
    refused(await s.assignPaper(admin, T1, exam, [S1], null), "not_allowed"); // someone else's draft
    refused(await s.assignPaper(admin, T4, exam, [S1], null), "not_allowed"); // no question access
    refused(await s.assignPaper(admin, S1, exam, [S1], null), "not_allowed");
    refused(await s.assignPaper(admin, T2, exam, [], null), "no_students");
    refused(await s.assignPaper(admin, T2, exam, [S1], "2020-01-01"), "bad_date");
    refused(await s.assignPaper(admin, T2, exam, [S1], "soon"), "bad_date");
    refused(await s.assignPaper(admin, ADMIN, exam, [S3], null), "not_your_student"); // guardian has not approved
    refused(await s.assignPaper(admin, ADMIN, exam, [T1], null), "not_your_student");
    assert.equal((await db.query("select 1 from revision_assignments")).rows.length, 0);
    assert.deepEqual((await s.getAssignments(admin, T2, exam))!.students.map((x) => x.id), [S1]);
    assert.equal(await s.getAssignments(admin, T1, exam), null);
  });

  test("only the chosen student can take an unpublished paper, and the teacher sees the first result", async () => {
    refused(await startPaper(S1, exam), "not_found");
    assert.equal(ok(await s.assignPaper(admin, T2, exam, [S1, S1], later)).done, 1);
    const [mine] = await s.getMyAssignments(admin, S1);
    assert.deepEqual([mine.id, mine.set_by, mine.late, mine.done_at, mine.open_id, new Date(mine.due_at!).toISOString()], [exam, "Teacher Two", false, null, null, "2099-01-31T20:59:59.000Z"]);
    assert.deepEqual(await s.getMyAssignments(admin, S2), []);
    assert.deepEqual(await s.getPapers(admin, G), []);
    refused(await startPaper(S2, exam), "not_found");

    const { id } = ok(await startPaper(S1, exam));
    assert.equal((await s.getMyAssignments(admin, S1))[0].open_id, id);
    ok(await s.submitAttempt(admin, S1, id));
    const again = ok(await startPaper(S1, exam)).id;
    const right = (await db.query<{ o: string }>("select answer_key ->> 'option' o from revision_attempt_items where attempt_id = $1", [again])).rows[0].o;
    ok(await s.saveAnswer(admin, S1, again, 1, { option: right }));
    ok(await s.submitAttempt(admin, S1, again));
    const [row] = (await s.getAssignments(admin, T2, exam))!.students;
    assert.deepEqual([row.attempt_id, row.percent, row.late], [id, 0, false]);
    assert.equal((await s.getMyAssignments(admin, S1))[0].attempt_id, id);
    assert.equal((await s.listAssessments(admin, T2)).find((p) => p.id === exam)!.assigned, 1);
  });

  test("a missed date shows as late, another teacher can't take it back, and taking it back closes the paper", async () => {
    const second = await paper(T2, [q], "Second paper");
    ok(await s.assignPaper(admin, T2, second, [S1], null));
    await db.query("update revision_assignments set due_at = now() - interval '1 day' where assessment_id = $1", [second]);
    assert.equal((await s.getMyAssignments(admin, S1)).find((p) => p.id === second)!.late, true);
    refused(await s.unassignPaper(admin, T1, second, S1), "not_found");
    ok(await s.unassignPaper(admin, T2, second, S1));
    refused(await startPaper(S1, second), "not_found");
  });

  test("an administrator can set any paper; a teacher no longer teaching the student stops seeing them", async () => {
    const third = await paper(T2, [q], "Third paper");
    assert.equal(ok(await s.assignPaper(admin, ADMIN, third, [S1, S2], later)).done, 2);
    assert.equal(ok(await s.assignPaper(admin, T2, third, [S1], null)).done, 0); // the administrator's date stands
    await db.exec(`update subscriptions set status = 'cancelled' where student_id = '${S1}'`);
    assert.deepEqual((await s.getAssignments(admin, T2, third))!.students, []);
    await db.exec(`update subscriptions set status = 'active' where student_id = '${S1}'`);
    await s.removeUserRevision(admin, S2);
    assert.equal((await db.query("select 1 from revision_assignments where student_id = $1", [S2])).rows.length, 0);
  });

  test("copying the unit printed beside the gap is not marked wrong", async () => {
    const id = await approved({ kind: "fill_blank", difficulty: "easy", prompt: "The area is ____ square centimetres.", explanation: "Four by six.", marks: 1, accepted: ["24"] });
    const units = await paper(ADMIN, [id], "Units paper");
    ok(await s.publishAssessment(admin, ADMIN, units, true));
    const test = ok(await startPaper(S1, units)).id;
    ok(await s.saveAnswer(admin, S1, test, 1, { text: "24 sq cm" }));
    ok(await s.submitAttempt(admin, S1, test));
    assert.equal(Number((await s.getAttempt(admin, S1, test))!.marks_obtained), 1);
  });

  test("the chosen day ends at midnight in Kenya", () => {
    assert.deepEqual([endOfDay("2027-01-31"), endOfDay(""), endOfDay(null), endOfDay("2027-13-01"), endOfDay("31/01/2027")], ["2027-01-31T20:59:59.000Z", null, null, undefined, undefined]);
  });
});

describe("changing marks after a test", () => {
  let attempt: string;
  const read = async (actor: string) => (await s.getStaffAttempt(admin, actor, attempt))!;
  const item = (a: Attempt, kind: string) => a.items.find((i) => i.question.kind === kind)!;

  before(async () => {
    const ids = [
      await approved(mcq("How many days are in a week?", opts("7", "6", "5", "8"))),
      await approved({ kind: "fill_blank", difficulty: "easy", prompt: "A baby dog is a ____.", explanation: "It is a puppy.", marks: 1, accepted: ["puppy"] }),
      await approved({ kind: "short_answer", difficulty: "easy", prompt: "Why do we wash our hands?", explanation: "To remove germs.", marks: 2, points: [{ text: "Removes germs", keywords: ["germ*"], marks: 2 }] }),
      await approved(mcq("Which day comes after Monday?", opts("Tuesday", "Sunday", "Friday", "Monday"))),
    ];
    const id = await paper(T2, ids, "Marks paper");
    ok(await s.publishAssessment(admin, T2, id, true));
    attempt = ok(await startPaper(S1, id)).id;
    const open = (await s.getAttempt(admin, S1, attempt))!;
    const wrong = open.items[0].question.options!.find((o) => o.text === "6")!.id;
    const answers: Response[] = [{ option: wrong }, { text: "whelp" }, { text: "To stop bacteria and dirt" }];
    for (const [i, r] of answers.entries()) ok(await s.saveAnswer(admin, S1, attempt, i + 1, r));
    assert.equal(await s.getStaffAttempt(admin, ADMIN, attempt), null); // not while the test is running
    ok(await s.submitAttempt(admin, S1, attempt));
  });

  test("only the student's own teacher and an administrator can open the test", async () => {
    for (const who of [T1, T4, S1, S2]) assert.equal(await s.getStaffAttempt(admin, who, attempt), null);
    const a = await read(T2);
    assert.deepEqual([a.student_id, a.student_name, a.changes, Number(a.marks_obtained)], [S1, "Student One", [], 0]);
  });

  test("their teacher can correct typed answers, and the result, progress and record follow", async () => {
    const a = await read(T2);
    const typed = item(a, "fill_blank");
    refused(await s.markWrittenAnswer(admin, T1, typed.id!, 1, ""), "not_found"); // question access, but not their teacher
    refused(await s.markWrittenAnswer(admin, T2, typed.id!, 2, ""), "bad_marks");
    ok(await s.markWrittenAnswer(admin, T2, typed.id!, 1, "Whelp is also right."));
    ok(await s.markWrittenAnswer(admin, T2, item(a, "short_answer").id!, 1.5, "Good idea."));
    const b = await read(T2);
    assert.deepEqual([Number(b.marks_obtained), b.correct_count, b.partial_count, b.incorrect_count, b.unanswered_count], [2.5, 1, 1, 1, 1]);
    assert.deepEqual(b.changes.map((c) => [c.position, Number(c.first_marks), c.by]), [[2, 0, "Teacher Two"], [3, 0, "Teacher Two"]]);
    const seen = item((await s.getAttempt(admin, S1, attempt))!, "fill_blank");
    assert.deepEqual([seen.outcome, seen.feedback, seen.marked_by_teacher], ["correct", "Whelp is also right.", true]);
    assert.ok((await s.getStudentReport(admin, T2, S1))!.topics.some((t) => t.percent > 0));
  });

  test("only an administrator can change a chosen answer's marks, and nobody can mark an empty one", async () => {
    const a = await read(ADMIN);
    refused(await s.markWrittenAnswer(admin, T2, a.items[0].id!, 1, ""), "admin_marks");
    ok(await s.markWrittenAnswer(admin, ADMIN, a.items[0].id!, 1, "The question was unclear."));
    refused(await s.markWrittenAnswer(admin, ADMIN, a.items[3].id!, 1, ""), "not_found");
    assert.equal(Number((await read(ADMIN)).marks_obtained), 3.5);
  });
});
