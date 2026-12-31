// Diagrams, tables and pictures that can go with a question. Drawn by components/revision/Figure.tsx.
// Everything is described as plain data, so a diagram can never carry code into a page.

import { describePicture, pictureOf } from "@/lib/revision/pictures";
import { OBJECTS, SHAPES, type ObjectName, type Shape } from "@/lib/revision/shapes";

export const DRAWINGS = ["plant", "circuit", "lever", "cell"] as const;
export type Drawing = (typeof DRAWINGS)[number];
export { OBJECTS, SHAPES, type ObjectName, type Shape } from "@/lib/revision/shapes";
export const COINS = [1, 5, 10, 20] as const;
export const NOTES = [50, 100, 200, 500, 1000] as const;

export type Figure =
  | { type: "table"; headers: string[]; rows: string[][]; caption?: string }
  | { type: "bars"; labels: string[]; values: number[]; unit?: string; caption?: string }
  | { type: "fraction"; parts: number; shaded: number }
  | { type: "number_line"; from: number; to: number; step: number; mark?: number }
  | { type: "rectangle"; width: string; height: string }
  | { type: "triangle"; base: string; height?: string; side?: string; right?: boolean }
  | { type: "circle"; radius?: string; diameter?: string }
  | { type: "angle"; degrees: number; label?: string }
  | { type: "flow"; steps: string[]; loop?: boolean }
  /** A labelled scientific drawing. `label` replaces the part names with letters when true. */
  | { type: "drawing"; name: Drawing; letters?: boolean }
  /** Things to count, in one or more groups. The last `crossed` things have a line through them, for taking away. */
  | { type: "objects"; item: ObjectName; groups: number[]; crossed?: number }
  | { type: "shapes"; shapes: Shape[] }
  | { type: "clock"; hour: number; minute: number }
  /** Kenyan money, drawn simply: 1, 5, 10 and 20 are coins, larger amounts are notes. */
  | { type: "money"; amounts: number[] }
  /** Pictures, letters or numbers side by side, named as in lib/revision/pictures.ts. "?" is an empty box. */
  | { type: "row"; items: string[] }
  | { type: "image"; path: string; alt: string };

const str = (v: unknown, max = 60): v is string => typeof v === "string" && v.trim() !== "" && v.length <= max;
const opt = (v: unknown) => v === undefined || str(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const whole = (v: unknown, min: number, max: number): v is number => num(v) && Number.isInteger(v) && v >= min && v <= max;
const strings = (v: unknown, min: number, max: number, len = 60): v is string[] =>
  Array.isArray(v) && v.length >= min && v.length <= max && v.every((x) => typeof x === "string" && x.length <= len);

export const IMAGE_BUCKET = "revision-images";
export const isImagePath = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(v);

/** Is this a figure we know how to draw? Checked before saving and again before drawing. */
export function isFigure(v: unknown): v is Figure {
  if (typeof v !== "object" || v === null) return false;
  const f = v as Record<string, unknown>;
  switch (f.type) {
    case "table":
      return strings(f.headers, 1, 6) && Array.isArray(f.rows) && f.rows.length >= 1 && f.rows.length <= 12 &&
        f.rows.every((r) => strings(r, (f.headers as string[]).length, (f.headers as string[]).length, 120)) && opt(f.caption);
    case "bars":
      return strings(f.labels, 2, 10, 20) && Array.isArray(f.values) && f.values.length === f.labels.length &&
        f.values.every((n) => num(n) && n >= 0) && f.values.some((n) => n > 0) && opt(f.unit) && opt(f.caption);
    case "fraction":
      return num(f.parts) && Number.isInteger(f.parts) && f.parts >= 2 && f.parts <= 16 && num(f.shaded) && Number.isInteger(f.shaded) && f.shaded >= 0 && f.shaded <= f.parts;
    case "number_line":
      return num(f.from) && num(f.to) && num(f.step) && f.step > 0 && f.to > f.from && (f.to - f.from) / f.step <= 20 && (f.mark === undefined || num(f.mark));
    case "rectangle":
      return str(f.width) && str(f.height);
    case "triangle":
      return str(f.base) && opt(f.height) && opt(f.side) && (f.right === undefined || typeof f.right === "boolean");
    case "circle":
      return opt(f.radius) && opt(f.diameter) && (str(f.radius) || str(f.diameter));
    case "angle":
      return num(f.degrees) && f.degrees > 0 && f.degrees < 360 && opt(f.label);
    case "flow":
      return strings(f.steps, 2, 6, 40) && f.steps.every((s) => s.trim() !== "");
    case "drawing":
      return (DRAWINGS as readonly unknown[]).includes(f.name);
    case "objects": {
      if (!(OBJECTS as readonly unknown[]).includes(f.item) || !Array.isArray(f.groups) || f.groups.length < 1 || f.groups.length > 6) return false;
      if (!f.groups.every((n) => whole(n, 1, 10))) return false;
      const total = (f.groups as number[]).reduce((a, b) => a + b, 0);
      return total <= 30 && (f.crossed === undefined || whole(f.crossed, 1, total));
    }
    case "shapes":
      return Array.isArray(f.shapes) && f.shapes.length >= 1 && f.shapes.length <= 8 && f.shapes.every((s) => (SHAPES as readonly unknown[]).includes(s));
    case "clock":
      return whole(f.hour, 1, 12) && whole(f.minute, 0, 59);
    case "money":
      return Array.isArray(f.amounts) && f.amounts.length >= 1 && f.amounts.length <= 8 && f.amounts.every((n) => ([...COINS, ...NOTES] as unknown[]).includes(n));
    case "row":
      return strings(f.items, 1, 7, 20) && f.items.every((s) => pictureOf(s) !== null);
    case "image":
      return isImagePath(f.path) && str(f.alt, 300);
    default:
      return false;
  }
}

// Said so that a child who can't see the picture can still work the answer out, without being told it.
const SHAPE_WORDS: Record<Shape, string> = {
  circle: "a perfectly round shape", square: "a shape with 4 corners and 4 equal sides", rectangle: "a shape with 4 corners, 2 long sides and 2 short sides",
  triangle: "a shape with 3 straight sides", oval: "a long round shape, like an egg",
};
const handAt = (hour: number, minute: number) => (minute === 0 ? `at ${hour}` : `between ${hour} and ${(hour % 12) + 1}`);

/** The same figure in words, for screen readers. */
export function describeFigure(f: Figure): string {
  switch (f.type) {
    case "table": return f.caption ?? "Table";
    case "bars": return `Bar graph${f.caption ? `: ${f.caption}` : ""}. ${f.labels.map((l, i) => `${l} ${f.values[i]}${f.unit ? ` ${f.unit}` : ""}`).join(", ")}`;
    case "fraction": return `A bar cut into ${f.parts} equal parts with ${f.shaded} shaded`;
    case "number_line": return `Number line from ${f.from} to ${f.to} in steps of ${f.step}${f.mark === undefined ? "" : ", with an arrow at one point"}`;
    case "rectangle": return `Rectangle ${f.width} long and ${f.height} wide`;
    case "triangle": return `${f.right ? "Right-angled triangle" : "Triangle"} with base ${f.base}${f.height ? `, height ${f.height}` : ""}${f.side ? `, longest side ${f.side}` : ""}`;
    case "circle": return f.radius ? `Circle with radius ${f.radius}` : `Circle with diameter ${f.diameter}`;
    case "angle": return `An angle marked ${f.label ?? `${f.degrees}°`}`;
    case "flow": return `${f.steps.join(", then ")}${f.loop ? ", then back to the start" : ""}`;
    case "drawing": return `Labelled drawing: ${{ plant: "a flowering plant", circuit: "a simple electric circuit", lever: "a lever", cell: "a plant cell" }[f.name]}`;
    case "objects": {
      const total = f.groups.reduce((a, b) => a + b, 0);
      let n = 0;
      return `Picture to count. ${f.groups.map((g, i) => `${f.groups.length > 1 ? `Group ${i + 1}: ` : ""}${Array.from({ length: g }, () => (++n > total - (f.crossed ?? 0) ? `crossed out ${f.item}` : f.item)).join(", ")}`).join(". ")}`;
    }
    case "shapes": return `Picture of ${f.shapes.map((s) => SHAPE_WORDS[s]).join(", then ")}`;
    case "clock": return `Clock. The short hand is ${handAt(f.hour, f.minute)}. The long hand is ${f.minute % 5 === 0 ? `at ${f.minute / 5 || 12}` : `${f.minute} small marks after 12`}`;
    case "money": return `Kenyan money: ${f.amounts.map((n) => `${n} shilling ${n < 50 ? "coin" : "note"}`).join(", ")}`;
    case "row": return `${f.items.length > 1 ? "Pictures in a row" : "Picture"}: ${f.items.map((s) => describePicture(pictureOf(s)!)).join("; ")}`;
    case "image": return f.alt;
  }
}
