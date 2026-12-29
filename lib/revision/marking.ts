// Marks a test. Pure functions: the same rules run on the server and in the tests, and never in the browser
// (the browser doesn't have the answers).

import type { AnswerKey, MarkingPoint, Outcome, QuestionKind, Response } from "@/lib/revision/rules";

export interface Mark {
  outcome: Outcome;
  marks: number;
  feedback: string | null;
  /** A teacher should look at it: the marks are a first estimate. */
  review: boolean;
  /** Why a teacher should look, in words for the teacher. */
  why?: string;
}

/** Small differences that never make an answer wrong: capitals, spaces, full stops, 1,200 for 1200, 0.50 for 0.5. */
export function normalise(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[−–—]/g, "-")
    .replace(/×/g, "x")
    .replace(/(\d),(?=\d{3}(?!\d))/g, "$1")
    .replace(/\d+\.\d+/g, (n) => String(Number(n)))
    .replace(/(\d)\s+(?=[a-z%°])/g, "$1")
    .replace(/\s*([/:=+])\s*/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["']+|["'.,;!?]+$/g, "")
    .trim();
}

const words = (text: string) => ` ${normalise(text).replace(/[^\p{L}\p{N}%°/.'-]+/gu, " ").replace(/[.'-]+(?=\s|$)/g, "").replace(/(\d)(?=\p{L})/gu, "$1 ").replace(/\s+/g, " ").trim()} `;

/**
 * Is this keyword in the answer? Whole words only. "evaporat*" also matches evaporates and evaporation; "*somwa" also
 * matches kinasomwa, because Kiswahili verbs change at the start;
 * "heat+water" needs both, in any order. Numbers must match exactly, with or without a unit after them ("36" matches
 * "36 cm" and "36cm", never "360").
 */
export function hasKeyword(answer: string, keyword: string): boolean {
  const text = words(answer);
  return keyword.split("+").every((part) => {
    const open = /[^\d]\*$/.test(part.trim());
    const start = part.trim().startsWith("*") ? "" : " ";
    const word = words(part.trim().replace(/^\*|\*$/g, "")).trim();
    return word !== "" && text.includes(`${start}${word}${open ? "" : " "}`);
  });
}

/**
 * The marks an answer earns for one point. Normally any keyword earns them all. When keywords use |, as in
 * "fish*|fishing, boat*|transport", each one between the commas is a separate idea worth 1 mark, so "any two" works.
 */
function earned(point: MarkingPoint, answer: string): number {
  const found = point.keywords.filter((k) => k.split("|").some((same) => hasKeyword(answer, same))).length;
  return point.keywords.some((k) => k.includes("|")) ? Math.min(found, point.marks) : found ? point.marks : 0;
}

const tokens = (text: string) => words(text).trim().split(" ").map((w) => w.replace(/^\/|\/$/g, "")).filter(Boolean);
const CUT = "ǂ"; // stands where copied words were, so the words on each side never join into a phrase

/**
 * The answer without the parts copied from the question: seven words or more in a row, a whole sentence of the question
 * (four words or more), or an answer that is nothing but a piece of the question. "Join these sentences" and the like
 * need the question's own words, so there only a copy from its very first word counts.
 */
function ownWords(prompt: string, answer: string, reading: boolean): string[] {
  const asked = tokens(prompt);
  const rewrite = /^(?:join|change|rewrite|unganisha|geuza|andika sentensi)\b/i.test(prompt);
  const sentences = new Set(normalise(prompt).split(/[.?!:;"]+(?=\s|$)|"/).map((s) => tokens(s)).filter((s) => s.length >= 4).map((s) => s.join(" ")));
  const given = tokens(answer);
  const out: string[] = [];
  for (let i = 0; i < given.length; ) {
    let best = 0;
    for (let j = 0; j < (rewrite ? 1 : asked.length); j++) {
      let n = 0;
      while (i + n < given.length && given[i + n] === asked[j + n] && j + n < asked.length) n++;
      best = Math.max(best, n);
    }
    let cut = best >= 7 || (best >= 4 && best === given.length && !reading) ? best : 0;
    for (let n = best; !cut && n >= 4; n--) if (sentences.has(given.slice(i, i + n).join(" "))) cut = n;
    if (cut) out.push(CUT);
    else out.push(given[i]);
    i += cut || 1;
  }
  return out;
}

const NOT = /(?:^| )(?:not?|never|cannot|without|\p{L}+n't|si|sio|siyo|hakuna|hapana)(?= |$)/u;
const clauses = (answer: string) => answer.toLowerCase().split(/[.,;:!?](?=\s|$)|\n|\s(?:and|but|while|whereas|because|so|na|lakini|bali|ilhali)\s/).map((c) => words(c)).filter((c) => c.trim());

/** What makes the computer unsure about a short answer. Null when nothing does. */
function doubt(points: MarkingPoint[], own: string[], answer: string, got: number[], prompt: string, model: string): string | null {
  const asked = new Set(tokens(prompt).filter((w) => w.length > 3));
  const about = points.map((p) => tokens(p.text).filter((w) => asked.has(w)));
  const parts = clauses(answer);
  const total = got.reduce((a, b) => a + b, 0);
  if (total === 0) {
    const topic = new Set([...[...asked].filter((w) => w.length > 4), ...tokens(`${model} ${points.map((p) => p.text).join(" ")}`).filter((w) => w.length > 4)]);
    const mine = own.filter((w) => w !== CUT);
    return mine.length >= 6 && mine.some((w) => topic.has(w)) ? "It earned no marks, but the student wrote about the topic. The idea may be right in other words." : null;
  }
  if (/\bdifferences? between\b|\btofauti kati\b/i.test(prompt)) return "The question asks for a difference. Check that the student has not swapped the two things.";
  for (const [i, p] of points.entries()) {
    if (!got[i]) continue;
    const keys = p.keywords.flatMap((k) => k.split("|"));
    const holds = parts.filter((c) => keys.some((k) => hasKeyword(c, k)));
    const mine = about[i].filter((w) => !about.some((a, j) => j !== i && a.includes(w)));
    const theirs = about.flatMap((a, j) => (j === i ? [] : a.filter((w) => !about[i].includes(w))));
    const has = (c: string, list: string[]) => list.some((w) => c.includes(` ${w} `));
    if (mine.length && holds.length && holds.every((c) => has(c, theirs) && !has(c, mine))) return "Two parts of the answer may be swapped.";
    if (!NOT.test(words(p.text)) && !keys.some((k) => NOT.test(words(k))) && holds.length && holds.every((c) => NOT.test(c))) return "The answer says \"not\" next to a key idea, so it may mean the opposite.";
  }
  return null;
}

function markWritten(points: MarkingPoint[], answer: string, total: number, long: boolean, prompt: string, model: string): Mark {
  // In a reading question a quotation is evidence, as long as the student also says something of their own.
  const reading = /^(?:read|soma)\b/i.test(prompt);
  const own = ownWords(prompt, answer, reading);
  const mine = own.join(" ");
  const quoted = reading && points.some((p) => earned(p, mine) > 0);
  const scored = points.map((p) => ({ ...p, got: earned(p, quoted ? answer : mine) }));
  const copied = own.includes(CUT) && !quoted && points.some((p, i) => earned(p, answer) > scored[i].got);
  const hit = scored.filter((p) => p.got === p.marks);
  const partly = scored.filter((p) => p.got > 0 && p.got < p.marks);
  const missed = scored.filter((p) => p.got === 0);
  const marks = Math.min(total, scored.reduce((sum, p) => sum + p.got, 0));
  const list = (ps: MarkingPoint[]) => ps.map((p) => p.text.replace(/[.\s]+$/, "")).join("; ");
  const feedback = [
    copied ? "Words copied from the question earn no marks. Use your own words." : "",
    hit.length ? `You covered: ${list(hit)}.` : "",
    ...partly.map((p) => `You have ${p.got} of ${p.marks} for: ${list([p])}.`),
    missed.length ? `To earn more marks, add: ${list(missed)}.` : partly.length ? "" : "You covered every point in the marking guide.",
  ].filter(Boolean).join(" ");
  const quote = reading && copied && marks < total && tokens(answer).length < 0.6 * tokens(prompt).length;
  const why = long ? null : quote ? "Part of the answer is a quotation from the passage, which earned no marks by itself." : doubt(points, own, own.includes(CUT) && !quoted ? mine : answer, scored.map((p) => p.got), prompt, model);
  return { outcome: marks >= total ? "correct" : marks > 0 ? "partial" : "incorrect", marks, feedback, review: long || why !== null, ...(why ? { why } : {}) };
}

const UNITS: [RegExp, string][] = [
  [/^(?:square|sq\.?)(?:centimet(?:re|er)s?|cms?)$|^(?:centimet(?:re|er)s|cm)(?:squared|\^2)$/, "cm2"],
  [/^(?:square|sq\.?)(?:met(?:re|er)s?|m)$|^(?:met(?:re|er)s|m)(?:squared|\^2)$/, "m2"],
  [/^(?:kilomet(?:re|er)s?perhour|kmperhour|km\/hr|kmph|kph)$/, "km/h"],
  [/^(?:met(?:re|er)spersecond|mpersecond|m\/sec)$/, "m/s"],
  [/^(?:centimet(?:re|er)s?|cms)$/, "cm"],
  [/^met(?:re|er)s?$/, "m"],
  [/^(?:kilomet(?:re|er)s?|kms)$/, "km"],
  [/^degrees?$/, "°"],
  [/^pascals?$/, "pa"],
];
/** One spelling for a short answer: no spaces (except between two numbers), 7 244 the same as 7244, and one name for each unit. */
function plain(text: string): string {
  const joined = normalise(text).replace(/^\d{1,3}(?: \d{3})+$/, (n) => n.replace(/ /g, "")).replace(/(\D) +| +(?=\D)/g, "$1");
  return joined.replace(/^([-+]?[\d./]+)(\D.*)$/, (all, n: string, unit: string) => {
    const same = UNITS.find(([like]) => like.test(unit));
    return same ? n + same[1] : all;
  });
}

/**
 * Does this fill a gap correctly? Copying the words next to the gap is not a mistake: for "Soil ____ is ..." both
 * "erosion" and "soil erosion" are right, and so is "KSh 680" or "24 sq cm" when the unit is printed beside the gap.
 */
function fills(prompt: string, accepted: string[], answer: string): boolean {
  if (accepted.some((a) => normalise(a) === normalise(answer))) return true;
  const [left = "", right = ""] = prompt.replace(/\$/g, "").split(/_{2,}/);
  const before = left.split(/[.:;?!](?=\s|$)/).pop()!.trim().split(/\s+/).filter(Boolean);
  const after = right.split(/[.,:;?!(]/)[0].trim().split(/\s+/).filter(Boolean);
  const money = /^ksh$/i.test(before.at(-1) ?? "");
  const tidy = (text: string) => plain(money ? text.replace(/^\s*(?:ksh|kes|shs?)\b\.?|(?:\/[=-]|\s*(?:shillings|shs?|ksh))\s*$/gi, "") : text.replace(/^\s*(?:the|an?)\s+(?=\S)/i, ""));
  const given = tidy(answer);
  const joinLeft = /\s$/.test(left) ? " " : "";
  const joinRight = /^\s/.test(right) ? " " : "";
  return accepted.some((a) =>
    [0, 1, 2, 3, 4].some((i) => i <= before.length && [0, 1, 2, 3, 4].some((j) => j <= after.length &&
      tidy(`${i ? before.slice(-i).join(" ") + joinLeft : ""}${a}${j ? joinRight + after.slice(0, j).join(" ") : ""}`) === given)));
}

export function markAnswer(kind: QuestionKind, key: AnswerKey, response: Response, total: number, prompt = ""): Mark {
  const none: Mark = { outcome: "unanswered", marks: 0, feedback: null, review: false };
  if (!response) return none;
  if (kind === "multiple_choice" || kind === "true_false") {
    if (!("option" in response)) return none;
    const right = response.option === key.option;
    return { outcome: right ? "correct" : "incorrect", marks: right ? total : 0, feedback: null, review: false };
  }
  const text = "text" in response ? response.text : "";
  if (!text.trim()) return none;
  if (kind === "fill_blank") {
    const right = fills(prompt, key.accepted, text);
    return { outcome: right ? "correct" : "incorrect", marks: right ? total : 0, feedback: null, review: false };
  }
  return markWritten(key.points, text, total, kind === "long_answer", prompt, key.model_answer ?? "");
}
