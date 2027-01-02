// An exam paper as a PDF: the students' copy must never show an answer, and the marking guide must fit it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { answerLines, mayPrint, printedOptions, printedPrompt } from "@/lib/revision/paper";
import { starterQuestions } from "@/lib/revision/starter";
import * as s from "@/lib/revision/service";
import { createTestDb } from "./helpers/db";
import { fakeAdmin } from "./helpers/fake-admin";
import { ID, seedWorld } from "./helpers/seed";

const all = starterQuestions().map((q) => ({ ...q, id: q.key }));
const choices = all.filter((q) => q.kind === "multiple_choice");
const P = "11111111-1111-4111-8111-111111111111";

test("the right answer is not always the same letter, and the order stays the same each time", () => {
  const count: Record<string, number> = {};
  for (const q of choices) {
    const printed = printedOptions(P, q);
    assert.deepEqual(printed, printedOptions(P, { ...q, options: [...q.options!].reverse() }), q.key);
    assert.deepEqual(printed.map((o) => o.text).sort(), q.options!.map((o) => o.text).sort(), q.key);
    const right = printed.filter((o) => o.correct);
    assert.deepEqual(right.map((o) => o.text), q.options!.filter((o) => o.correct).map((o) => o.text), q.key);
    count[right[0].letter] = (count[right[0].letter] ?? 0) + 1;
  }
  for (const letter of "ABC") assert.ok(count[letter] > choices.length * 0.18, `${letter}: ${count[letter]}`);
  const other = "22222222-2222-4222-8222-222222222222";
  assert.ok(choices.filter((q) => printedOptions(P, q)[0].text !== printedOptions(other, q)[0].text).length > choices.length / 2);
});

test("answers that are letters, and 'none of them', keep their natural place", () => {
  const q = { id: "q", kind: "multiple_choice" as const, options: ["B", "None of them", "A", "C"].map((text, i) => ({ text, correct: i === 0 })) };
  assert.deepEqual(printedOptions(P, q).map((o) => [o.letter, o.text]), [["A", "A"], ["B", "B"], ["C", "C"], ["D", "None of them"]]);
  const tf = { id: "q", kind: "true_false" as const, options: [{ text: "True", correct: false }, { text: "False", correct: true }] };
  assert.deepEqual(printedOptions(P, tf).map((o) => o.text), ["True", "False"]);
});

test("room to write", () => {
  assert.deepEqual([["short_answer", 1], ["short_answer", 3], ["long_answer", 10], ["long_answer", 15], ["fill_blank", 1], ["multiple_choice", 1]].map(([kind, marks]) => answerLines({ kind, marks } as never)), [2, 6, 20, 20, 0, 0]);
  assert.match(printedPrompt("The capital is ____."), /_{18}\.$/);
});

test("the students' copy gives nothing away: with every answer changed, it comes out the same", { timeout: 120_000 }, () => {
  const sample = [...all.filter((q) => q.figure), ...all.filter((_, i) => i % 9 === 0)];
  const changed = sample.map((q) => ({ ...q, options: q.options?.map((o, i, l) => ({ ...o, correct: l[(i + 1) % l.length].correct })), accepted: q.accepted && ["zzz"], points: q.points && [{ text: "zzz", keywords: ["zzz"], marks: q.marks }], model_answer: q.model_answer && "zzz", explanation: "zzz", common_mistake: "zzz" }));
  const papers = [...sample, ...changed].map((q) => ({ paper: { id: P, title: "End of term", kind: "mock_exam", grade_code: q.grade, duration_minutes: 40, instructions: "Answer all.", status: "draft" }, subject: "Subject", questions: [q] }));
  const dir = mkdtempSync(join(tmpdir(), "paper-"));
  writeFileSync(join(dir, "papers.json"), JSON.stringify(papers));
  const out = JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "tests/helpers/render-printed-paper.tsx", join(dir, "papers.json")], { encoding: "utf8", maxBuffer: 2e8 })) as [string, string][];
  rmSync(dir, { recursive: true });
  const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  sample.forEach((q, i) => {
    const [paper, guide] = out[i];
    assert.equal(paper, out[i + sample.length][0], q.key);
    assert.ok(!paper.includes("MARKING GUIDE"), q.key);
    assert.ok(words(guide).includes("MARKING GUIDE") && words(guide).includes("Why: "), q.key);
    if (q.kind === "multiple_choice") assert.ok(words(guide).includes(`Answer: ${printedOptions(P, q).find((o) => o.correct)!.letter}.`), q.key);
  });
});

test("every letter and name on a drawing is inside the drawing", () => {
  const source = readFileSync("components/revision/Figure.tsx", "utf8");
  const size = Object.fromEntries([...source.match(/const SIZE[^;]+;/)![0].matchAll(/(\w+): \[(\d+), (\d+)\]/g)].map((m) => [m[1], [Number(m[2]), Number(m[3])]]));
  for (const name of ["plant", "circuit", "lever", "cell"]) {
    const block = source.match(new RegExp(`\\n  ${name}: \\[([\\s\\S]*?)\\n  \\],`))![1];
    const parts = [...block.matchAll(/to: \[(\d+), (\d+)\]/g)];
    assert.ok(parts.length >= 3, name);
    // A label below its line is written 12 lower, and the tails of its letters need about 4 more.
    for (const p of [...block.matchAll(/from: \[(\d+), (\d+)\], to: \[(\d+), (\d+)\]/g)].map((m) => m.slice(1).map(Number)).filter(([x1, y1, x2, y2]) => x2 - x1 <= 15 && y2 > y1)) assert.ok(p[3] + 16 <= size[name][1], `${name}: ${p}`);
  }
});

test("who may print: administrators, whoever made it, and question managers once it is published; nobody else", async () => {
  const { ADMIN, T1, T2, T4, S1, SUBJECT } = ID;
  const db = await createTestDb();
  await seedWorld(db);
  const admin = fakeAdmin(db) as unknown as s.Admin;
  const ok = <T extends object>(r: s.Result<T>) => { assert.ok(r.ok, JSON.stringify(r)); return r as { ok: true } & T; };
  const topicId = ok(await s.saveTopic(admin, ADMIN, { subjectId: SUBJECT, grade: "G6", strand: "Numbers", subStrand: "Whole numbers", topic: "Numbers", outcomes: [] })).id;
  for (const t of [T1, T2]) ok(await s.setEditor(admin, ADMIN, t, true));
  const { id: q } = ok(await s.saveQuestion(admin, ADMIN, { id: null, version: null, topicId, data: { kind: "fill_blank", difficulty: "easy", prompt: "7 + 5 = ____", explanation: "Count on.", marks: 1, accepted: ["12"] } }));
  ok(await s.reviewQuestions(admin, ADMIN, [{ id: q, version: 1 }], "approve", ""));
  const { id } = ok(await s.saveAssessment(admin, T1, { id: null, title: "Mine", kind: "mock_exam", subjectId: SUBJECT, grade: "G6", minutes: 30, instructions: "", permission: "", questionIds: [q] }));
  const may = async (who: string) => { const p = await s.getAssessment(admin, who, id); return p !== null && mayPrint(who === ADMIN, who, p); };
  assert.deepEqual([await may(T1), await may(T2), await may(ADMIN)], [true, false, true]);
  for (const who of [T4, S1]) await assert.rejects(s.getAssessment(admin, who, id), /not_allowed/);
  ok(await s.publishAssessment(admin, T1, id, true));
  assert.equal(await may(T2), true);
});
