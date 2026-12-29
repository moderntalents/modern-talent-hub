// Fractions, powers and roots inside a question, written between dollar signs: "$\frac{3}{4}$", "$x^{2}$",
// "$\sqrt{16}$". A small, safe subset: it only ever produces text and simple layout, never HTML.

export type MathNode =
  | { t: "text"; s: string }
  | { t: "frac"; a: MathNode[]; b: MathNode[] }
  | { t: "sup"; a: MathNode[] }
  | { t: "sub"; a: MathNode[] }
  | { t: "sqrt"; a: MathNode[] };

const SYMBOLS: Record<string, string> = {
  times: "×", div: "÷", pm: "±", le: "≤", ge: "≥", ne: "≠", pi: "π", degree: "°", angle: "∠", cdot: "·", rightarrow: "→", Delta: "Δ", theta: "θ",
};

export function parseMath(src: string): MathNode[] {
  let i = 0;
  const group = (): MathNode[] => {
    if (src[i] !== "{") return i < src.length ? [{ t: "text", s: src[i++] }] : [];
    i++;
    const out = run("}");
    i++; // the closing bracket (or the end, if it was forgotten)
    return out;
  };
  const run = (end: string | null): MathNode[] => {
    const out: MathNode[] = [];
    const text = (s: string) => {
      const last = out[out.length - 1];
      if (last?.t === "text") last.s += s;
      else out.push({ t: "text", s });
    };
    while (i < src.length && src[i] !== end) {
      const c = src[i];
      if (c === "^" || c === "_") {
        i++;
        out.push({ t: c === "^" ? "sup" : "sub", a: group() });
      } else if (c === "\\") {
        const name = /^[a-zA-Z]+/.exec(src.slice(i + 1))?.[0] ?? "";
        i += 1 + name.length;
        if (name === "frac") out.push({ t: "frac", a: group(), b: group() });
        else if (name === "sqrt") out.push({ t: "sqrt", a: group() });
        else text(SYMBOLS[name] ?? name);
      } else {
        text(c);
        i++;
      }
    }
    return out;
  };
  return run(null);
}

const plain = (n: MathNode[]): string => n.map((x) => (x.t === "text" ? x.s : plain(x.a))).join("");
/** How the maths is read aloud: "3 over 4", "x to the power 2". */
export function speakMath(nodes: MathNode[]): string {
  return nodes
    .map((n) => {
      if (n.t === "text") return n.s;
      if (n.t === "frac") return ` ${speakMath(n.a)} over ${speakMath(n.b)} `;
      if (n.t === "sqrt") return ` square root of ${speakMath(n.a)} `;
      if (n.t === "sub") return plain(n.a);
      return plain(n.a) === "2" ? " squared" : ` to the power ${speakMath(n.a)}`;
    })
    .join("");
}

export type Piece = { t: "text"; s: string } | { t: "bold"; s: string } | { t: "math"; nodes: MathNode[] };
/** Splits a question's wording into plain text, **bold** words and $maths$. */
export function parseRich(text: string): Piece[] {
  return text
    .split(/(\$[^$\n]+\$|\*\*[^*\n]+\*\*)/)
    .filter(Boolean)
    .map((s) =>
      s.length > 2 && s.startsWith("$") && s.endsWith("$") ? { t: "math", nodes: parseMath(s.slice(1, -1)) }
        : s.length > 4 && s.startsWith("**") && s.endsWith("**") ? { t: "bold", s: s.slice(2, -2) }
          : { t: "text", s });
}
