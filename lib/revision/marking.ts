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

const NOT = /(?:^| )(?:not?|never|cannot|without|\p{L}+n't|si|sio|siyo|hakuna|hapana)(?= |$)/u;
const clauses = (answer: string) => answer.toLowerCase().split(/[.,;:!?](?=\s|$)|\n|\s(?:and|but|while|whereas|because|so|na|lakini|bali|ilhali)\s/).map((c) => words(c)).filter((c) => c.trim());

/** What the marking words of one point say: words to find, words that rule the answer out, and names of this part. */
function sorted(point: MarkingPoint) {
  const pick = (sign: string) => point.keywords.filter((k) => k.startsWith(sign)).map((k) => k.slice(1).trim());
  return { find: point.keywords.filter((k) => !/^[@!]/.test(k)), never: pick("!"), names: pick("@").filter((n) => n !== "*"), anyOrder: point.keywords.includes("@*") };
}

/**
 * hasKeyword, and more: "heart*&fast*" needs both in the same part of a sentence, "tree*&!cut*" needs the first without
 * the second there, "not" beside & means any word such as not, never or without, and "^no" must begin the answer.
 */
function holds(answer: string, keyword: string): boolean {
  if (keyword.startsWith("^")) return words(answer).replace(/^(?: ǂ)+(?= )/, "").startsWith(` ${words(keyword.slice(1)).trim()} `);
  if (!keyword.includes("&")) return hasKeyword(answer, keyword);
  return clauses(answer).some((c) => keyword.split("&").every((p) => {
    const part = p.trim().replace(/^!/, "");
    return (part === "not" ? NOT.test(c) : hasKeyword(c, part)) !== p.trim().startsWith("!");
  }));
}

/**
 * The marks an answer earns for one point. Normally any keyword earns them all. When keywords use |, as in
 * "fish*|fishing, boat*|transport", each one between the commas is a separate idea worth 1 mark, so "any two" works.
 * A keyword that begins with ! rules the answer out: "!hard*&fast*" gives no marks for hard rock that wears away fast.
 * `whole` is the same answer with its full stops and commas, for the signs that look at one part of a sentence.
 */
function earned(point: MarkingPoint, answer: string, whole = answer): number {
  const { find, never } = sorted(point);
  if (never.some((k) => holds(whole, k))) return 0;
  const found = find.filter((k) => k.split("|").some((same) => holds(/[&^]/.test(same) ? whole : answer, same))).length;
  return find.some((k) => k.includes("|")) ? Math.min(found, point.marks) : found ? point.marks : 0;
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


/** Where a word or a keyword such as "loss*" or "4i+6j" (its first part) begins in a piece of an answer. */
function places(text: string, keyword: string): number[] {
  const part = keyword.split(/[&+]/)[0].trim();
  const word = (part.startsWith("*") ? "" : " ") + words(part.replace(/^\*|\*$/g, "")).trim() + (/[^\d]\*$/.test(part) ? "" : " ");
  const out: number[] = [];
  for (let at = text.indexOf(word); word.trim() && at >= 0; at = text.indexOf(word, at + 1)) out.push(at);
  return out;
}

/**
 * For a question with two results, "@total" among the marking words is a name of the part this point answers. A result
 * that the student gives only under the name of another part is in the wrong place. Results without any names must come
 * in the order of the question, unless a point has "@*", for results that speak for themselves in any order. Returns, for each point, whether its result is in the wrong place.
 */
function misplaced(points: MarkingPoint[], answer: string): boolean[] {
  const parts = points.map(sorted);
  const no = points.map(() => false), cut = answer.includes("ǂ");
  if (parts.filter((p) => p.names.length).length < 2) return no;
  // A name in capitals, such as AS, is only that name in capitals: "as" is an ordinary word.
  const capitals = parts.flatMap((p) => p.names).filter((n) => /^[A-Z]{2,}$/.test(n));
  const name = (n: string) => (capitals.includes(n) ? `ǂ${n.toLowerCase()}` : n);
  const text = capitals.reduce((t, n) => t.replace(new RegExp(`\\b${n}\\b`, "g"), name(n)), answer).replace(/\([^()]*\)/g, (list) => list.replace(/[,;]/g, " "));
  const right = points.map(() => false), wrong = points.map(() => false);
  const plainAt = points.map(() => Infinity);
  let before: number[] = [], offset = 0;
  for (const raw of text.split(/[.,;!?](?=\s|$)|\n|\s(?:and|but|while|whereas|na|lakini|bali|ilhali)\s/i)) {
    const c = words(raw);
    if (!c.trim()) continue;
    const named = parts.flatMap((p, i) => p.names.flatMap((n) => places(c, name(n)).map((at) => ({ i, at }))));
    const found = parts.flatMap((p, i) => (p.names.length ? p.find.filter((k) => holds(c, k)).flatMap((k) => places(c, k).map((at) => ({ i, at }))) : []));
    const owners = [...new Set(named.length ? named.map((n) => n.i) : before)];
    const loose = (k: { i: number; at: number }) => (plainAt[k.i] = Math.min(plainAt[k.i], offset + k.at));
    if (!owners.length) found.forEach(loose);
    else if (owners.length === 1) {
      // Beside the named part's own result, another number is most likely working, or a result with no name.
      const own = found.some((k) => k.i === owners[0]);
      for (const k of found) if (k.i === owners[0]) right[k.i] = true; else if (own) loose(k); else wrong[k.i] = true;
    }
    else if (found.length) {
      // Names of two parts in one piece: each result belongs to the name before it, or after it when a result comes first.
      // An answer that repeats the question has lost its full stops here, so there either side will do.
      const first = Math.min(...named.map((n) => n.at)) <= Math.min(...found.map((k) => k.at));
      const near = (at: number, first: boolean) => named.filter((n) => (first ? n.at <= at : n.at >= at)).sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0]?.i;
      const fits = new Set(found.map((k) => k.i)).size === 1 || found.some((k) => near(k.at, first) === k.i || (cut && near(k.at, !first) === k.i));
      for (const k of found) (fits ? right : wrong)[k.i] = true;
    }
    before = !found.length && new Set(named.map((n) => n.i)).size === 1 ? [named[0].i] : [];
    offset += c.length;
  }
  const lost = points.map((_, i) => wrong[i] && !right[i] && plainAt[i] === Infinity);
  const bare = points.map((_, i) => !right[i] && plainAt[i] < Infinity);
  const order = bare.flatMap((b, i) => (b ? [plainAt[i]] : []));
  const reversed = !parts.some((p) => p.anyOrder) && order.some((at, i) => i > 0 && at < order[i - 1]);
  return points.map((_, i) => lost[i] || (bare[i] && (reversed || lost.some((l, j) => l && j !== i))));
}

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
    const keys = sorted(p).find.flatMap((k) => k.split("|"));
    const said = parts.filter((c) => keys.some((k) => holds(c, k)));
    const mine = about[i].filter((w) => !about.some((a, j) => j !== i && a.includes(w)));
    const theirs = about.flatMap((a, j) => (j === i ? [] : a.filter((w) => !about[i].includes(w))));
    const has = (c: string, list: string[]) => list.some((w) => c.includes(` ${w} `));
    if (mine.length && said.length && said.every((c) => has(c, theirs) && !has(c, mine))) return "Two parts of the answer may be swapped.";
    if (!NOT.test(words(p.text)) && !keys.some((k) => NOT.test(words(k))) && said.length && said.every((c) => NOT.test(c))) return "The answer says \"not\" next to a key idea, so it may mean the opposite.";
  }
  return null;
}

function markWritten(points: MarkingPoint[], answer: string, total: number, long: boolean, prompt: string, model: string): Mark {
  // In a reading question a quotation is evidence, as long as the student also says something of their own.
  const reading = /^(?:read|soma)\b/i.test(prompt);
  const own = ownWords(prompt, answer, reading);
  const mine = own.join(" ");
  const quoted = reading && points.some((p) => earned(p, mine) > 0);
  const whole = own.includes(CUT) && !quoted ? mine : answer;
  const astray = misplaced(points, whole);
  const scored = points.map((p, i) => ({ ...p, got: astray[i] ? 0 : earned(p, quoted ? answer : mine, whole) }));
  const swapped = astray.some(Boolean);
  const copied = own.includes(CUT) && !quoted && points.some((p, i) => earned(p, answer) > scored[i].got);
  const hit = scored.filter((p) => p.got === p.marks);
  const partly = scored.filter((p) => p.got > 0 && p.got < p.marks);
  const missed = scored.filter((p) => p.got === 0);
  const marks = Math.min(total, scored.reduce((sum, p) => sum + p.got, 0));
  const list = (ps: MarkingPoint[]) => ps.map((p) => p.text.replace(/[.\s]+$/, "")).join("; ");
  const feedback = [
    copied ? "Words copied from the question earn no marks. Use your own words." : "",
    swapped ? "Check which part of the question each of your answers belongs to." : "",
    hit.length ? `You covered: ${list(hit)}.` : "",
    ...partly.map((p) => `You have ${p.got} of ${p.marks} for: ${list([p])}.`),
    missed.length ? `To earn more marks, add: ${list(missed)}.` : partly.length ? "" : "You covered every point in the marking guide.",
  ].filter(Boolean).join(" ");
  const quote = reading && copied && marks < total && tokens(answer).length < 0.6 * tokens(prompt).length;
  const why = long ? null : quote ? "Part of the answer is a quotation from the passage, which earned no marks by itself." : swapped ? "Two parts of the answer may be swapped." : doubt(points, own, whole, scored.map((p) => p.got), prompt, model);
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
