// The starter questions are kept as short lines of text, so a teacher can read them and thousands more can be
// added. Every one is original and AI-written; they go into the review queue and none is live until an
// administrator approves it.
//
//   @ Mathematics | G4                        subject (exactly as in the subjects table) and grade
//   # Numbers > Whole numbers > Place value   strand > sub-strand > topic
//   - Read and write numbers up to 10,000     a learning outcome
//   M e | question | right | wrong | wrong | wrong | explanation | common mistake
//   T e | question | true or false | explanation | common mistake
//   F i | question with ____ | answer ; another answer | explanation | common mistake
//   S i | question | point :: keyword, keyword ;; point :: keyword | model answer | explanation | common mistake
//   L a | the same as S, with more marks
//   fig {"type":"fraction","parts":8,"shaded":3}   a diagram for the question above it
//
// e, i, a = easy, intermediate, advanced. A marking point is worth 1 mark, or 2 with ":: 2" at its end.
// A keyword ending in * matches any ending, and one starting with * any beginning; + means both words are needed.
// Signs for stricter marking, used only where a question has them (see holds and misplaced in ../marking.ts):
//   heart*&fast*   both in the same part of a sentence;  tree*&!cut*  the first without the second;  build*&not  with a "not"
//   !more current  no marks for this point;  ^no  the answer begins with it;  @total  a name of the part this result belongs to
//   @*  results without a name may come in any order
// For "any two", give one point ":: 2" and write each idea as same|same, with commas between ideas: 1 mark for each.

import type { Figure } from "@/lib/revision/figures";
import type { Difficulty, MarkingPoint, QuestionData, QuestionKind } from "@/lib/revision/rules";

export interface StarterQuestion extends QuestionData {
  key: string;
  subject: string;
  grade: string;
  strand: string;
  sub_strand: string;
  topic: string;
  outcomes: string[];
}

const LEVEL: Record<string, Difficulty> = { e: "easy", i: "intermediate", a: "advanced" };
const KIND: Record<string, QuestionKind> = { M: "multiple_choice", T: "true_false", F: "fill_blank", S: "short_answer", L: "long_answer" };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function points(text: string): MarkingPoint[] {
  return text.split(" ;; ").map((p) => {
    const [what, keywords, marks] = p.split(" :: ").map((x) => x.trim());
    return { text: what, keywords: (keywords ?? "").split(",").map((k) => k.trim()).filter(Boolean), marks: marks ? Number(marks) : 1 };
  });
}

export function parseStarter(source: string): StarterQuestion[] {
  const out: StarterQuestion[] = [];
  let subject = "", grade = "", place: string[] = [], outcomes: string[] = [], n = 0;
  for (const raw of source.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const bad = (why: string): never => {
      throw new Error(`Starter question: ${why}: ${line.slice(0, 120)}`);
    };
    if (line.startsWith("@ ")) {
      [subject, grade] = line.slice(2).split("|").map((x) => x.trim());
      continue;
    }
    if (line.startsWith("# ")) {
      place = line.slice(2).split(" > ").map((x) => x.trim());
      if (place.length !== 3) bad("strand > sub-strand > topic");
      outcomes = [];
      n = 0;
      continue;
    }
    if (line.startsWith("- ")) {
      outcomes.push(line.slice(2));
      continue;
    }
    if (line.startsWith("fig ")) {
      out[out.length - 1].figure = JSON.parse(line.slice(4)) as Figure;
      continue;
    }
    const [head, prompt, ...rest] = line.split(" | ").map((x) => x.trim());
    const [k, d] = head.split(" ");
    const kind = KIND[k] ?? bad("unknown kind");
    const difficulty = LEVEL[d] ?? bad("unknown level");
    const base = {
      key: `${slug(grade)}-${slug(subject)}-${slug(place[2])}-${++n}`, subject, grade, strand: place[0], sub_strand: place[1], topic: place[2], outcomes,
      kind, difficulty, prompt, marks: 1, exam_style: difficulty === "advanced",
    };
    const expect = (count: number) => (rest.length === count || rest.length === count + 1) || bad(`expected ${count} or ${count + 1} parts, found ${rest.length}`);
    if (kind === "multiple_choice") {
      expect(5);
      out.push({ ...base, options: rest.slice(0, 4).map((text, i) => ({ text, correct: i === 0 })), explanation: rest[4], common_mistake: rest[5] ?? null });
    } else if (kind === "true_false") {
      expect(2);
      if (rest[0] !== "true" && rest[0] !== "false") bad("true or false");
      const [yes, no] = subject === "Kiswahili" ? ["Kweli", "Si kweli"] : ["True", "False"];
      out.push({ ...base, options: [{ text: yes, correct: rest[0] === "true" }, { text: no, correct: rest[0] === "false" }], explanation: rest[1], common_mistake: rest[2] ?? null });
    } else if (kind === "fill_blank") {
      expect(2);
      out.push({ ...base, accepted: rest[0].split(";").map((a) => a.trim()).filter(Boolean), explanation: rest[1], common_mistake: rest[2] ?? null });
    } else {
      expect(3);
      const p = points(rest[0]);
      out.push({ ...base, points: p, marks: p.reduce((sum, x) => sum + x.marks, 0), model_answer: rest[1], explanation: rest[2], common_mistake: rest[3] ?? null });
    }
  }
  return out;
}
