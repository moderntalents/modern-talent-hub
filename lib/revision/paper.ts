import { createHash } from "node:crypto";
import type { QuestionData } from "@/lib/revision/rules";

// A paper as it is printed. Server only.

/** The same people who may set a paper for students: an administrator, whoever made it, or anyone who manages questions once it is published. */
export const mayPrint = (admin: boolean, userId: string, paper: { created_by: string | null; status: string }) =>
  admin || paper.created_by === userId || paper.status === "published";

const place = (s: string) => createHash("sha256").update(s).digest("hex");
const last = (text: string) => /^(none|all) (of|are)\b|^(both|neither) (of|are)\b/i.test(text.trim());

/**
 * The answers to choose from, in the order they are printed. The question bank often holds the right answer first,
 * so they are mixed. The same paper always gets the same order: the marking guide's letters must match a paper that
 * was printed last week. True and false keep their order, and so do answers that are themselves letters (A, B, C).
 */
export function printedOptions(paperId: string, q: Pick<QuestionData, "kind" | "options"> & { id: string }): { letter: string; text: string; correct: boolean }[] {
  const options = (q.options ?? []).map((o) => ({ text: o.text, correct: Boolean(o.correct) }));
  if (q.kind === "multiple_choice") {
    const letters = options.filter((o) => !last(o.text)).every((o) => /^[A-Z]$/.test(o.text.trim()));
    const key = (o: { text: string }) => (letters ? o.text.trim() : place(`${paperId}|${q.id}|${o.text}`));
    options.sort((a, b) => Number(last(a.text)) - Number(last(b.text)) || (key(a) < key(b) ? -1 : 1));
  }
  return options.map((o, i) => ({ ...o, letter: String.fromCharCode(65 + i) }));
}

/** Empty lines to write on: two for each mark, and at least two. */
export const answerLines = (q: Pick<QuestionData, "kind" | "marks">) =>
  q.kind === "short_answer" || q.kind === "long_answer" ? Math.min(20, Math.max(2, q.marks * 2)) : 0;

/** A gap wide enough to write a word in. */
export const printedPrompt = (prompt: string) => prompt.replace(/_{3,}/g, "_".repeat(18));
