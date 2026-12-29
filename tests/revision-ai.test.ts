// The AI question writer, which is off until MTH chooses to pay for it. A stand-in replaces Claude: no request leaves.

import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import type Anthropic from "@anthropic-ai/sdk";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb } from "./helpers/db";
import { seedWorld, ID } from "./helpers/seed";
import { fakeAdmin } from "./helpers/fake-admin";
import { AI_MODEL, writeQuestions, type AiRequest } from "@/lib/revision/ai";
import * as s from "@/lib/revision/service";

const good = (n: number) => ({
  prompt: `What is ${n} + 1?`, explanation: "Count on one.", common_mistake: "Counting back.", marks: 1,
  options: [n + 1, n, n + 2, n + 3].map((t, i) => ({ text: String(t), correct: i === 0 })), accepted: [], points: [], model_answer: "",
});
const check = (number: number, ok = true) => ({ number, answer_correct: ok, curriculum_fit: true, difficulty_fit: true, note: ok ? "Fine." : "The answer is wrong." });

function fakeClaude(replies: (object | Error)[], stop = "end_turn") {
  const sent: { model: string; messages: { content: string }[] }[] = [];
  const client = { beta: { messages: { stream: (body: (typeof sent)[number]) => ({
    finalMessage: async () => {
      sent.push(body);
      const reply = replies.shift()!;
      if (reply instanceof Error) throw reply;
      return { stop_reason: stop, usage: { input_tokens: 10, output_tokens: 20 }, content: [{ type: "text", text: JSON.stringify(reply) }] };
    },
  }) } } } as unknown as Anthropic;
  return { client, sent };
}

describe("the AI question writer", () => {
  let db: PGlite;
  let admin: s.Admin;
  let request: AiRequest;
  const jobs = async () => (await db.query<{ status: string; n: number }>("select status, count(*)::int n from revision_ai_jobs group by status order by status")).rows;
  before(async () => {
    delete process.env.ANTHROPIC_API_KEY;
    db = await createTestDb();
    await seedWorld(db);
    admin = fakeAdmin(db) as unknown as s.Admin;
    await s.saveTopic(admin, ID.ADMIN, { subjectId: ID.SUBJECT, grade: "G4", strand: "Numbers", subStrand: "Whole numbers", topic: "Adding", outcomes: ["Add"] });
    request = { topic: (await s.listManagedTopics(admin, ID.ADMIN, null, null))[0], kind: "multiple_choice", difficulty: "easy", count: 3 };
  });

  test("is off without a key, and says so", async () => {
    const r = await writeQuestions(admin, ID.ADMIN, request);
    assert.ok(!r.ok && /switched off/.test(r.message));
    assert.deepEqual(await jobs(), []);
  });

  test("everything it writes is checked a second time and waits for an administrator", async () => {
    const broken = { ...good(3), options: good(3).options.slice(0, 2) };
    const { client, sent } = fakeClaude([{ questions: [good(1), good(2), broken] }, { checks: [check(1), check(2, false), check(3)] }]);
    assert.deepEqual(await writeQuestions(admin, ID.ADMIN, request, client), { ok: true, added: 2, skipped: 1 });
    assert.equal(sent.length, 2);
    assert.equal(sent[0].model, AI_MODEL);
    const { items } = await s.listQuestions(admin, ID.ADMIN, {}, 10, 0);
    assert.deepEqual(items.map((q) => [q.status, q.origin]), [["in_review", "ai"], ["in_review", "ai"]]);
    assert.deepEqual(items.map((q) => q.ai_check!.ok).sort(), [false, true]);
    assert.doesNotMatch(JSON.stringify(sent), /Student (One|Two)|bbbbbbbb/); // nothing about any student
    assert.deepEqual(await jobs(), [{ status: "done", n: 1 }]);
  });

  test("a teacher can't use it, even with question access", async () => {
    await s.setEditor(admin, ID.ADMIN, ID.T1, true);
    const { client, sent } = fakeClaude([]);
    const r = await writeQuestions(admin, ID.T1, request, client);
    assert.equal(r.ok, false);
    assert.equal(sent.length, 0);
  });

  test("a failed or refused request adds nothing", async () => {
    for (const f of [fakeClaude([new Error("no credit")]), fakeClaude([{}], "refusal"), fakeClaude([{ questions: [] }])]) {
      assert.equal((await writeQuestions(admin, ID.ADMIN, request, f.client)).ok, false);
    }
    assert.equal((await s.listQuestions(admin, ID.ADMIN, {}, 10, 0)).total, 2);
    assert.deepEqual(await jobs(), [{ status: "done", n: 1 }, { status: "failed", n: 3 }]);
  });

  test("the monthly limit stops it before any request is made", async () => {
    process.env.REVISION_AI_MONTHLY_LIMIT = "2";
    const { client, sent } = fakeClaude([]);
    const r = await writeQuestions(admin, ID.ADMIN, request, client);
    delete process.env.REVISION_AI_MONTHLY_LIMIT;
    assert.ok(!r.ok && r.reason === "ai_limit");
    assert.equal(sent.length, 0);
  });
});

test("answers, keys and the server's code never reach the browser's side", () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${dir}/${f.name}`) : [`${dir}/${f.name}`]));
  const client = files("components/revision").filter((f) => /^"use client"/.test(readFileSync(f, "utf8")));
  assert.ok(client.length > 5);
  for (const f of client) {
    const code = readFileSync(f, "utf8");
    assert.doesNotMatch(code, /ANTHROPIC|SERVICE_ROLE|supabase\/admin|revision\/(marking|ai|starter)"/, f);
    assert.doesNotMatch(code, /import (?!type)[^;]*revision\/service"/, f); // only its types
  }
});
