// The AI question writer. SWITCHED OFF unless the website has an ANTHROPIC_API_KEY (Vercel, server only).
//
// Nothing else depends on it: students always practise from the approved bank and never cause a request. It is
// only ever used by an administrator, never sees anything about a student, and everything it writes goes into
// the review queue, where an administrator has to approve it, unless an administrator has switched on automatic
// approval (lib/revision/auto.ts), which publishes only what the second request found no problem with.
//
// Two separate requests: one writes the questions, a second, which is not shown the claimed answers' reasoning as
// its own work, solves and checks them. The check is advice for the reviewer; by itself it approves nothing.

import type Anthropic from "@anthropic-ai/sdk";
import { gradeLabel } from "@/lib/education";
import { cleanQuestion, call, importQuestions, type Admin, type Result } from "@/lib/revision/service";
import { friendlyRevisionError, reasonOf, type AiCheck, type Difficulty, type ManagedTopic, type QuestionData, type QuestionKind } from "@/lib/revision/rules";

export const AI_MODEL = "claude-opus-5-6";
export const AI_MAX_PER_REQUEST = 10;

export const isAiOn = () => Boolean(process.env.ANTHROPIC_API_KEY);
/** Questions a month, for the whole of MTH. REVISION_AI_MONTHLY_LIMIT changes it. */
export function aiMonthlyLimit(): number {
  const n = Number(process.env.REVISION_AI_MONTHLY_LIMIT);
  return Number.isInteger(n) && n >= 0 && process.env.REVISION_AI_MONTHLY_LIMIT ? n : 200;
}

const text = { type: "string" } as const;
const list = (items: object) => ({ type: "array", items }) as const;
const object = (properties: Record<string, object>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false }) as const;

const QUESTIONS = object({
  questions: list(object({
    prompt: text, explanation: text, common_mistake: text, marks: { type: "integer" },
    options: list(object({ text, correct: { type: "boolean" } })),
    accepted: list(text),
    points: list(object({ text, keywords: list(text), marks: { type: "integer" } })),
    model_answer: text,
  })),
});
const CHECKS = object({
  checks: list(object({
    number: { type: "integer" }, answer_correct: { type: "boolean" }, curriculum_fit: { type: "boolean" }, difficulty_fit: { type: "boolean" }, note: text,
  })),
});

const SHAPE: Record<QuestionKind, string> = {
  multiple_choice: "multiple choice: exactly four different options, exactly one correct. Each wrong option should come from a mistake a real learner makes. Leave accepted, points and model_answer empty.",
  true_false: 'true or false: exactly two options, "True" and "False" ("Kweli" and "Si kweli" for Kiswahili), one correct. Leave accepted, points and model_answer empty.',
  fill_blank: "fill in the blank: show the gap as ____. List every spelling or form that should count in accepted. Leave options and points empty.",
  short_answer: "short written answer worth 1 to 4 marks. Give marking points whose marks add up to marks, each with several keywords a learner might use, and a model_answer. In keywords, a trailing * matches any ending and + means both words are needed. Leave options and accepted empty.",
  long_answer: "long written answer worth 5 to 10 marks. Give marking points whose marks add up to marks, each with several keywords a learner might use, and a model_answer. In keywords, a trailing * matches any ending and + means both words are needed. Leave options and accepted empty.",
};

export interface AiRequest { topic: ManagedTopic; kind: QuestionKind; difficulty: Difficulty; count: number }

const describe = ({ topic, kind, difficulty }: AiRequest) =>
  [`Curriculum: Kenya CBC. Grade: ${gradeLabel(topic.grade_code)}. Learning area: ${topic.subject}.`,
    `Strand: ${topic.strand}. Sub-strand: ${topic.sub_strand}. Topic: ${topic.name}.`,
    topic.outcomes.length ? `Learning outcomes:\n${topic.outcomes.map((o) => `- ${o}`).join("\n")}` : "",
    `Level: ${difficulty}. Kind: ${kind.replace("_", " ")}.`].filter(Boolean).join("\n");

type Usage = { input: number; output: number };
/** One request that must answer in the given JSON shape. */
async function ask(client: Anthropic, prompt: string, schema: Record<string, unknown>, usage: Usage): Promise<unknown> {
  const response = await client.beta.messages
    .stream({
      model: AI_MODEL,
      max_tokens: 32000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema } },
      messages: [{ role: "user", content: prompt }],
    })
    .finalMessage();
  usage.input += response.usage.input_tokens;
  usage.output += response.usage.output_tokens;
  if (response.stop_reason !== "end_turn") throw new Error(`no usable answer (${response.stop_reason})`);
  const block = response.content.findLast((b) => b.type === "text");
  return JSON.parse(block?.type === "text" ? block.text : "null");
}

export async function writeQuestions(admin: Admin, actor: string, request: AiRequest, client?: Anthropic): Promise<Result<{ added: number; skipped: number }>> {
  if (!client && !isAiOn()) return { ok: false, message: "The AI question writer is switched off. It needs an API key in Vercel first." };
  const count = Math.min(AI_MAX_PER_REQUEST, Math.max(1, Math.round(request.count) || 5));
  let job: string;
  try {
    job = await call<string>(admin, "revision_ai_start", { p_admin: actor, p_topic: request.topic.id, p_count: count, p_monthly_limit: aiMonthlyLimit() });
  } catch (err) {
    return { ok: false, message: friendlyRevisionError((err as Error).message), reason: reasonOf((err as Error).message) ?? undefined };
  }
  const usage: Usage = { input: 0, output: 0 };
  const finish = (status: "done" | "failed", added: number, error: string | null) =>
    call(admin, "revision_ai_finish", { p_job: job, p_status: status, p_added: added, p_model: AI_MODEL, p_input: usage.input, p_output: usage.output, p_error: error });
  try {
    // Loaded only when it is used, so it costs the rest of the site nothing.
    const api = client ?? new (await import("@anthropic-ai/sdk")).default({ timeout: 240_000, maxRetries: 1 });
    const place = describe(request);
    const written = (await ask(api, `Write ${count} original practice questions for school learners in Kenya.

${place}

What each question looks like: ${SHAPE[request.kind]}

Write every question yourself. Do not copy or closely follow questions from textbooks, KICD materials or past examination papers. Use everyday Kenyan settings and names where they help, wording a learner in this grade can read, and facts that are certain. Kiswahili learning areas are written in Kiswahili. Write fractions, powers and roots between dollar signs, for example $\\frac{3}{4}$, $x^{2}$ and $\\sqrt{16}$, and never use a dollar sign for money. The questions cannot have pictures, so do not refer to one.

The explanation teaches: it says why the answer is right, step by step, in two to four short sentences. common_mistake names the mistake learners most often make here and how to avoid it.`, QUESTIONS, usage)) as { questions: QuestionData[] };

    const questions = written.questions.slice(0, count)
      .map((q) => cleanQuestion({ ...q, kind: request.kind, difficulty: request.difficulty }))
      .filter((q): q is QuestionData => q !== null);
    if (!questions.length) throw new Error("no complete questions came back");

    const checked = (await ask(api, `Check these practice questions before a person reviews them. They are for:

${place}

Solve each question yourself first, then compare with the answer given. answer_correct: the marked answer is right, no other option is also right, and the explanation is accurate. curriculum_fit: it belongs to this grade and topic. difficulty_fit: it suits the level. note: one or two plain sentences for the reviewer, saying exactly what is wrong if anything is.

${JSON.stringify(questions.map((q, i) => ({ number: i + 1, prompt: q.prompt, options: q.options, accepted: q.accepted, points: q.points, model_answer: q.model_answer, explanation: q.explanation })))}`, CHECKS, usage)) as { checks: (Omit<AiCheck, "ok"> & { number: number })[] };

    const items = questions.map((q, i) => {
      const c = checked.checks.find((x) => x.number === i + 1);
      const ai_check: AiCheck = c
        ? { answer_correct: c.answer_correct, curriculum_fit: c.curriculum_fit, difficulty_fit: c.difficulty_fit, note: c.note.slice(0, 500), ok: c.answer_correct && c.curriculum_fit && c.difficulty_fit }
        : { answer_correct: false, curriculum_fit: false, difficulty_fit: false, ok: false, note: "The automatic check did not cover this question." };
      return { ...q, topic_id: request.topic.id, ai_check };
    });
    // One at a time, so one badly formed question doesn't lose the others.
    let added = 0;
    for (const item of items) {
      const r = await importQuestions(admin, actor, [item]);
      if (r.ok) added += r.added;
    }
    await finish("done", added, null);
    return { ok: true, added, skipped: count - added };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[revision] AI question writer failed:", message);
    await finish("failed", 0, message).catch(() => {});
    return { ok: false, message: "The AI question writer couldn't finish. Nothing was added. Please try again later." };
  }
}
