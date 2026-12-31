// Picture answers for children who can't read yet (PP1 and PP2). An answer is still kept as plain words, such as
// "cow", "4 eggs" or "b"; this file decides which picture those words stand for. Drawn by components/revision/Picture.tsx.

import { OBJECTS, SHAPES, type ObjectName, type Shape } from "@/lib/revision/shapes";

export const PICTURES = [
  "apple", "banana", "bed", "book", "bus", "cat", "chair", "cloud", "comb", "cow", "cup", "dog", "ear", "eye", "fire", "fish", "flower", "foot", "goat",
  "good morning", "good night", "goodbye", "hand", "hat", "hen", "key", "knife", "leaf", "moon", "mouth", "nose", "pencil", "plate", "pot", "rain", "roots",
  "shoe", "soap", "spoon", "stem", "sun", "table", "teeth", "thank you", "tongue", "toothbrush", "towel", "umbrella", "water", "wind",
  "bell", "bend", "bible", "bin", "bird", "boat", "church", "clap", "crawl", "dates", "drum", "eating", "gift", "jump", "kaaba", "manger", "meeting a friend",
  "mosque", "pray", "prayer mat", "qur'an", "rabbit", "rainbow", "run", "sheep", "shirt", "sit", "sleeping", "snake", "sneezing", "stone",
] as const;
export type PictureName = (typeof PICTURES)[number];
export const COLOURS = ["red", "blue", "green", "yellow", "orange", "black"] as const;
export type Colour = (typeof COLOURS)[number];

/** The first letters of the Arabic alphabet, and their names. */
const ARABIC: Record<string, string> = { "ا": "alif", "ب": "ba", "ت": "ta", "ث": "tha", "ج": "jim", "ح": "ha", "خ": "kha", "د": "dal" };

export type Token =
  | { t: "picture"; name: PictureName }
  | { t: "object"; name: ObjectName; count: number; plain: boolean }
  | { t: "shape"; name: Shape }
  | { t: "colour"; name: Colour }
  /** A number or sum sign, a letter or a pair of letters, or "?" for a missing one. */
  | { t: "sign"; text: string }
  /** A word to read, written **cat**, so it is never swapped for its picture. */
  | { t: "word"; text: string };

const has = <T extends string>(list: readonly T[], v: string): v is T => (list as readonly string[]).includes(v);

/** What a short answer is a picture of, or null when it is ordinary writing. */
export function pictureOf(text: string): Token | null {
  const s = text.trim();
  const word = /^\*\*([a-z]{2,8})\*\*$/i.exec(s);
  if (word) return { t: "word", text: word[1] };
  if (/^(?:\d{1,2}|[a-z]{1,2}|[+?])$/i.test(s)) return { t: "sign", text: s };
  if (Object.hasOwn(ARABIC, s)) return { t: "sign", text: s };
  const name = s.toLowerCase();
  if (has(PICTURES, name)) return { t: "picture", name };
  if (has(SHAPES, name)) return { t: "shape", name };
  if (has(COLOURS, name)) return { t: "colour", name };
  if (has(OBJECTS, name)) return { t: "object", name, count: 1, plain: true };
  const many = /^(\d{1,2}) ([a-z]+)$/.exec(name);
  if (many) {
    const count = Number(many[1]);
    const thing = OBJECTS.find((o) => many[2] === (count === 1 ? o : plural(o)));
    if (thing && count >= 1 && count <= 10) return { t: "object", name: thing, count, plain: false };
  }
  return null;
}
const plural = (o: ObjectName) => (o === "mango" ? "mangoes" : `${o}s`);

/** What the phone says when a child taps it. Nothing where hearing it would answer the question, or where phones say it badly. */
export function sayPicture(token: Token): string | null {
  switch (token.t) {
    case "word": return null;
    case "sign": return /^\d+$/.test(token.text) ? token.text : null;
    case "object": return token.plain ? token.name : plural(token.name);
    default: return token.name;
  }
}

/** The picture in words, for screen readers. */
export function describePicture(token: Token): string {
  switch (token.t) {
    case "sign": return Object.hasOwn(ARABIC, token.text) ? `the Arabic letter ${ARABIC[token.text]}` : token.text === "?" ? "an empty box" : token.text === "+" ? "and" : /^\d+$/.test(token.text) ? token.text : token.text.length > 1 ? `letters ${token.text.split("").join(" ")}` : `${token.text === token.text.toUpperCase() ? "big" : "small"} letter ${token.text}`;
    case "word": return `the word ${token.text}`;
    case "object": return Array.from({ length: token.count }, () => token.name).join(", ");
    default: return token.name;
  }
}
