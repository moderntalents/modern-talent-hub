// Automatic approval. Used only while an administrator has switched it on; otherwise the database gives it nothing to do.
//
// This file looks at one question at a time: is it whole, does its own answer earn full marks, is anything in it that a
// person should see first? The database adds the rest (repeats, who wrote it, what a person decided before) and makes the
// decision. Nothing here can prove a fact is true, except simple arithmetic, so AI-written questions also need the AI
// writer's second check. When in doubt a question waits for a person.

import { cleanQuestion, call, RevisionNotSetUp, type Admin } from "@/lib/revision/service";
import { markAnswer, normalise } from "@/lib/revision/marking";
import type { AnswerKey, AutoReason, ManagedQuestion, QuestionData } from "@/lib/revision/rules";

const UNFINISHED = /\b(lorem|ipsum|todo|tbc|tbd|asdf\w*|qwerty\w*|xxx+|test question|sample question|placeholder)\b|\?\?\?/i;
const CONTACT = /https?:|www\.|\b[\w-]+\.(com|org|net|ke|co|info|online)\b|\S+@\S+\.\w|(\+?254|\b0)[\s-]?[17]\d{2}[\s-]?\d{3}[\s-]?\d{3}\b|\b(whatsapp|telegram|instagram|tiktok|facebook)\b/i;
const UNSUITABLE = /\b(fuck\w*|shit\w*|bitch\w*|bastard\w*|porn\w*|nude|naked|rape[ds]?|rapist|suicide|malaya|matako|mboro|kuma)\b/i;
const PICTURE = /\b(picture|diagram|drawing|graph|chart|map|table|image|photo|figure)\s+(below|above|shown|here)\b|\b(the|this) (picture|diagram|drawing|graph|chart|image|photo) (shows?|below|above)\b|\b(look at|study|use) (the|this) (picture|diagram|drawing|graph|chart|map|table|image|photo)\b|\b(picha|mchoro|jedwali) (hii|huu|hili|ifuatayo|ufuatao|lifuatalo)\b/i;

/** The value of a sum such as "4,506 + 2,738" or "3 × (4 + 5)"; null when it isn't one. */
export function sumOf(text: string): number | null {
  const s = text.replace(/(\d),(?=\d{3}(\D|$))/g, "$1").replace(/[×x*]/g, "*").replace(/÷/g, "/").replace(/[−–]/g, "-").replace(/\s+/g, "");
  if (!/^[\d.+\-*/()]+$/.test(s) || !/\d[+\-*/(]/.test(s)) return null;
  let i = 0;
  const part = (): number => {
    if (s[i] === "-") { i++; return -part(); }
    if (s[i] === "(") { i++; const v = sum(); return s[i++] === ")" ? v : NaN; }
    const n = /^\d+(\.\d+)?/.exec(s.slice(i))?.[0];
    if (!n) return NaN;
    i += n.length;
    return Number(n);
  };
  const times = (): number => { let v = part(); while (s[i] === "*" || s[i] === "/") v = s[i++] === "*" ? v * part() : v / part(); return v; };
  const sum = (): number => { let v = times(); while (s[i] === "+" || s[i] === "-") v = s[i++] === "+" ? v + times() : v - times(); return v; };
  const v = sum();
  return i === s.length && Number.isFinite(v) ? v : null;
}

/** True when the question is a plain sum and the answer marked right is a different number. */
function wrongSum(q: QuestionData): boolean {
  const asked = q.prompt.replaceAll("$", "").replace(/^\s*(what is|work out|calculate|find|evaluate|add|kokotoa|tafuta)\b:?/i, "").replace(/\s*=?\s*_*\s*[?.]*\s*$/, "");
  const right = sumOf(asked);
  const given = (q.kind === "multiple_choice" ? q.options?.filter((o) => o.correct).map((o) => o.text) : q.kind === "fill_blank" ? q.accepted : []) ?? [];
  const numbers = given.map((g) => g.replaceAll("$", "").replace(/[,\s]/g, "").replace(/[−–]/g, "-")).filter((g) => /^-?\d+(\.\d+)?$/.test(g)).map(Number);
  return right !== null && numbers.some((n) => Math.abs(n - right) > 1e-9);
}

/** Everything about this one question that a person should look at. Empty: nothing found. */
export function qualityProblems(q: QuestionData): AutoReason[] {
  const c = cleanQuestion(q);
  if (!c) return ["incomplete"];
  const found = new Set<AutoReason>();
  const written = c.kind === "short_answer" || c.kind === "long_answer";
  const options = c.options ?? [], accepted = c.accepted ?? [], points = c.points ?? [];
  const words = [c.prompt, c.explanation, c.common_mistake ?? "", c.model_answer ?? "", ...options.map((o) => o.text), ...accepted, ...points.flatMap((p) => [p.text, ...p.keywords])];
  const all = words.join("\n");

  if (c.prompt.length < 8 || c.explanation.length < 10 || (written && !c.model_answer) || (c.kind === "fill_blank" && !c.prompt.includes("__")) || UNFINISHED.test(all)) found.add("incomplete");
  if (options.length && (options.filter((o) => o.correct).length !== 1 || new Set(options.map((o) => normalise(o.text))).size !== options.length)) found.add("options");
  if (words.some((w) => (w.match(/\$/g) ?? []).length % 2)) found.add("layout");
  if (CONTACT.test(all) || UNSUITABLE.test(all)) found.add("flagged");
  if (c.figure?.type === "image") found.add("picture");
  else if (!c.figure && PICTURE.test(c.prompt)) found.add("missing_picture");
  if (wrongSum(c)) found.add("wrong_answer");

  const key: AnswerKey = { option: null, accepted, points, model_answer: c.model_answer ?? null, explanation: "", common_mistake: null };
  const marks = (text: string) => markAnswer(c.kind, key, { text }, c.marks, c.prompt).marks;
  if (c.kind === "fill_blank" && accepted.some((a) => marks(a) !== c.marks)) found.add("marking");
  if (written && c.model_answer && (marks(c.model_answer) !== c.marks || marks(c.prompt) > 0)) found.add("marking");
  return [...found];
}

export interface AutoResult { approved: number; held: number }
/**
 * Checks waiting questions: the given ones, or everything not looked at yet (with `again`, also those held before).
 * Never throws: if anything goes wrong the questions simply keep waiting for a person.
 */
export async function autoApprove(admin: Admin, actor: string, ids: string[] | null, again = false): Promise<AutoResult> {
  const total: AutoResult = { approved: 0, held: 0 };
  try {
    const queue = await call<ManagedQuestion[]>(admin, "revision_auto_queue", { p_actor: actor, p_ids: ids, p_again: again });
    for (let i = 0; i < queue.length; i += 100) {
      const items = queue.slice(i, i + 100).map((q) => ({ id: q.id, version: q.version, reasons: qualityProblems(q) }));
      const r = await call<AutoResult>(admin, "revision_auto_decide", { p_actor: actor, p_items: items });
      total.approved += r.approved;
      total.held += r.held;
    }
  } catch (err) {
    if (!(err instanceof RevisionNotSetUp)) console.error("[revision] automatic approval:", err instanceof Error ? err.message : err);
  }
  return total;
}
