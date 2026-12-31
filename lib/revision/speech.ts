// The words behind the "Read to me" button. The phone's or computer's own voice does the reading: nothing is sent to MTH or anyone else by us.

import { parseRich, speakMath } from "@/lib/revision/math";
import type { QuestionView } from "@/lib/revision/rules";

/** Grades whose tests have larger writing and the "Read to me" button. */
export const isYoungGrade = (grade: string): boolean => ["PG", "PP1", "PP2", "G1", "G2", "G3"].includes(grade);

/** Children who can't read yet: pictures to tap, a voice that starts by itself, five questions and no clock. */
export const isLittleGrade = (grade: string | null | undefined): boolean => ["PG", "PP1", "PP2"].includes(grade ?? "");
export const LITTLE_COUNT = 5;

export const speechLanguage = (subject: string): "sw" | "en" => (subject === "Kiswahili" ? "sw" : "en");

/** Text the way a teacher would read it out: "3 + ____ = 5" becomes "3 plus blank equals 5". */
export function spokenText(text: string, language: "sw" | "en" = "en"): string {
  const w = language === "sw"
    ? { blank: "nafasi", plus: "jumlisha", minus: "toa", times: "mara", divide: "gawanya kwa", equals: "ni sawa na" }
    : { blank: "blank", plus: "plus", minus: "take away", times: "times", divide: "divided by", equals: "equals" };
  return parseRich(text)
    .map((p) => (p.t === "math" ? speakMath(p.nodes) : p.s))
    .join("")
    .replace(/_{2,}/g, ` ${w.blank} `)
    .replace(/\+/g, ` ${w.plus} `)
    .replace(/−|(?<=\d\s*)-(?=\s*\d)/g, ` ${w.minus} `)
    .replace(/×/g, ` ${w.times} `)
    .replace(/÷/g, ` ${w.divide} `)
    .replace(/=/g, ` ${w.equals} `)
    .replace(/\s+/g, " ")
    .replace(/ ([.,?!])/g, "$1")
    .trim();
}

/** The A, B, C, D beside each choice. Left out when a choice is itself one letter ("B", as marked on a drawing), so "A" never stands beside "B". */
export const choiceBadge = (q: Pick<QuestionView, "options" | "kind">, i: number): string | null =>
  q.kind !== "multiple_choice" || (q.options ?? []).some((o) => /^[a-z]$/i.test(o.text.trim())) ? null : "ABCD"[i];

/** The whole question: its words, then each choice with its letter. The picture's description is left to screen readers.
 *  Small children hear the question only, and tap a picture to hear its name. */
export function spokenQuestion(q: Pick<QuestionView, "prompt" | "options" | "kind" | "subject">, little = false): string[] {
  const language = speechLanguage(q.subject);
  if (little) return [spokenText(q.prompt, language)];
  const choices = (q.options ?? []).map((o, i) => (choiceBadge(q, i) ? `${choiceBadge(q, i)}. ` : "") + spokenText(o.text, language));
  return [spokenText(q.prompt, language), ...choices];
}
