import { parseRich, speakMath, type MathNode } from "@/lib/revision/math";

function Maths({ nodes }: { nodes: MathNode[] }) {
  return nodes.map((n, i) => {
    if (n.t === "text") return <span key={i}>{n.s}</span>;
    if (n.t === "sup") return <sup key={i}><Maths nodes={n.a} /></sup>;
    if (n.t === "sub") return <sub key={i}><Maths nodes={n.a} /></sub>;
    if (n.t === "sqrt") return <span key={i}>√<span className="border-t border-current px-0.5"><Maths nodes={n.a} /></span></span>;
    return (
      <span key={i} className="mx-0.5 inline-flex flex-col items-center align-middle text-[0.85em] leading-tight">
        <span className="px-1"><Maths nodes={n.a} /></span>
        <span className="w-full border-t border-current px-1 text-center"><Maths nodes={n.b} /></span>
      </span>
    );
  });
}

/** A question's wording, with its fractions, powers and bold words. Only ever text: nothing in it can run. */
export function RichText({ text }: { text: string }) {
  return (
    <span className="whitespace-pre-wrap">
      {parseRich(text).map((p, i) =>
        p.t === "text" ? <span key={i}>{p.s}</span> : p.t === "bold" ? <strong key={i}>{p.s}</strong> : (
          <span key={i} className="keep-words whitespace-nowrap">
            <span aria-hidden="true"><Maths nodes={p.nodes} /></span>
            <span className="sr-only">{speakMath(p.nodes)}</span>
          </span>
        ),
      )}
    </span>
  );
}
