// The words behind the "Read to me" button. The phone's or computer's own voice does the reading: nothing is sent to MTH or anyone else by us.

import { parseRich, speakMath } from "@/lib/revision/math";
import type { QuestionView } from "@/lib/revision/rules";

/** Grades whose tests have larger writing and the "Read to me" button. */
export const isYoungGrade = (grade: string): boolean => ["PG", "PP1", "PP2", "G1", "G2", "G3"].includes(grade);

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

/** The whole question: its words, then each choice with its letter. The picture's description is left to screen readers. */
export function spokenQuestion(q: Pick<QuestionView, "prompt" | "options" | "kind" | "subject">): string[] {
  const language = speechLanguage(q.subject);
  const choices = (q.options ?? []).map((o, i) => (q.kind === "multiple_choice" ? `${"ABCD"[i]}. ` : "") + spokenText(o.text, language));
  return [spokenText(q.prompt, language), ...choices];
}
