// Diagrams, tables and pictures that can go with a question. Drawn by components/revision/Figure.tsx.
// Everything is described as plain data, so a diagram can never carry code into a page.

export const DRAWINGS = ["plant", "circuit", "lever", "cell"] as const;
export type Drawing = (typeof DRAWINGS)[number];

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
  | { type: "image"; path: string; alt: string };

const str = (v: unknown, max = 60): v is string => typeof v === "string" && v.trim() !== "" && v.length <= max;
const opt = (v: unknown) => v === undefined || str(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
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
    case "image":
      return isImagePath(f.path) && str(f.alt, 300);
    default:
      return false;
  }
}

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
    case "image": return f.alt;
  }
}
