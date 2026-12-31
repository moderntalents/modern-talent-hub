import { cleanQuestion, getQuestion, lookAtDecisions, reviewQuestions, saveQuestion, type Admin, type Decision, type Result } from "@/lib/revision/service";
import type { ManagedQuestion, QuestionData } from "@/lib/revision/rules";
import type { StarterQuestion } from "@/lib/revision/starter/parse";
import saved from "@/lib/revision/starter/marking-updates.json";

// Adding starter questions skips those that are already there, so a stricter marking guide never reaches them that way.
// This brings it to them. Only the marking words may change: a question is updated only when it is approved and every
// other word is the one we know, with the marking words it used to have. Anything else is left alone for a person.
// The app must know the marking signs first, so never go back to an older version while the new marking words are in use.

/** A starter question whose marking changed after it was approved, and the marking words it had before, point by point. */
export interface MarkingChange { key: string; was: string[][] }
export const MARKING_CHANGES = saved as MarkingChange[];

/** old: can be updated. new: already done. different: edited or not approved on this site, so left alone. */
export type MarkingState = "old" | "new" | "different" | "missing";
export interface MarkingRow { key: string; state: MarkingState; question: ManagedQuestion | null }
interface Known { starter: StarterQuestion; decision: Decision; was: string[][] }

const AT_ONCE = 8;
async function inParts<T, R>(items: T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += AT_ONCE) out.push(...(await Promise.all(items.slice(i, i + AT_ONCE).map(work))));
  return out;
}

const sorted = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sorted)
    : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)]))
      : v;
/** Everything a reader or the marker sees, in one fixed order. Who wrote it can't change, so it is left out. */
const words = (q: QuestionData, subject: string, grade: string, topic: string) => JSON.stringify(sorted([{ ...cleanQuestion(q), origin: null }, subject, grade, topic]));

function known(starters: StarterQuestion[], decisions: Decision[], changes: MarkingChange[]): Known[] {
  const byKey = new Map(starters.map((q) => [q.key, q])), decided = new Map(decisions.map((d) => [d.key, d]));
  return changes.flatMap(({ key, was }) => {
    const starter = byKey.get(key), decision = decided.get(key);
    return starter && starter.points?.length === was.length && decision?.decision === "approved" ? [{ starter, decision, was }] : [];
  });
}

/** Where each of them stands on this site. Changes nothing. Only an administrator may look. */
export async function lookAtMarking(admin: Admin, actor: string, starters: StarterQuestion[], decisions: Decision[], changes = MARKING_CHANGES): Promise<MarkingRow[]> {
  const list = known(starters, decisions, changes);
  if (!list.length) return [];
  const ids = new Map((await lookAtDecisions(admin, actor, list.map((k) => k.decision))).items.map((i) => [i.key, i.id]));
  return inParts(list, async ({ starter, was }): Promise<MarkingRow> => {
    const { key, subject, grade, topic } = starter;
    const id = ids.get(key);
    const question = id ? await getQuestion(admin, actor, id) : null;
    if (!question) return { key, state: "missing", question };
    const here = words(question, question.subject, question.grade_code, question.topic);
    const before: QuestionData = { ...starter, points: starter.points!.map((p, i) => ({ ...p, keywords: was[i] })) };
    const state = question.status !== "approved" ? "different"
      : here === words(starter, subject, grade, topic) ? "new"
        : here === words(before, subject, grade, topic) ? "old" : "different";
    return { key, state, question };
  });
}

/** Updates the ones that still have the old marking and approves each again at once. Pressing it twice is safe. */
export async function updateMarking(admin: Admin, actor: string, starters: StarterQuestion[], decisions: Decision[], changes = MARKING_CHANGES): Promise<Result<{ done: number; left: number }>> {
  const list = new Map(known(starters, decisions, changes).map((k) => [k.starter.key, k]));
  const old = (await lookAtMarking(admin, actor, starters, decisions, changes)).filter((r) => r.state === "old");
  const results = await inParts(old, async ({ key, question }) => {
    const q = question!, { starter, decision } = list.get(key)!;
    // The version numbers make sure nobody edited it since we looked, and that what we approve is what we saved.
    const saving = await saveQuestion(admin, actor, { id: q.id, version: q.version, topicId: q.topic_id, data: starter });
    return saving.ok && (await reviewQuestions(admin, actor, [{ id: q.id, version: q.version + 1 }], "approve", decision.note ?? "")).ok;
  });
  const done = results.filter(Boolean).length;
  return { ok: true, done, left: old.length - done };
}
