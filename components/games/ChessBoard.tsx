"use client";

import { useEffect, useMemo, useState } from "react";
import { inCheck, legalMoves, moveText, sideOf, squareName, type Move, type Position, type Side } from "@/lib/games/chess";

const NAMES: Record<string, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };

/** Our own drawings, so the pieces look the same on every phone. */
const SHAPES: Record<string, React.ReactNode> = {
  p: <><circle cx="22.5" cy="14" r="5.5" /><path d="M18 20h9l-1.500 3c1.500 5 4 7 5.500 11H14c1.500-4 4-6 5.500-11z" /><path d="M11.500 35h22v4h-22z" /></>,
  r: <><path d="M12 8h5v4h3.500V8h4v4H28V8h5v9l-3.500 3v12h-14V20L12 17z" /><path d="M10.500 34h24v5h-24z" /><path d="M15.500 20h14M15.500 31h14" fill="none" /></>,
  n: <><path d="M14 34c0-8 7-10 7-15-2 1-4 4-7 4.500-2 .300-4-2-3.500-4 1-4 5-6 6-9.500l1-4 3.500 3c8 .500 13 7 13 16 0 4-.500 7-.500 9z" /><path d="M11.500 35h23v4h-23z" /><circle cx="18.500" cy="14.500" r="1.200" className="detail" /></>,
  b: <><circle cx="22.500" cy="8" r="2.500" /><path d="M22.500 11c6 4 8.500 8.500 8.500 12.500 0 3.500-2.500 5.500-4 7.500h-9c-1.500-2-4-4-4-7.500 0-4 2.500-8.500 8.500-12.500z" /><path d="M22.500 16v8M18.500 20h8" fill="none" /><path d="M10.500 34c5-.500 9-1 12-3 3 2 7 2.500 12 3v5h-24z" /></>,
  q: <><path d="M9 14l5 17h17l5-17-7.500 9-1.500-13-4.500 12-4.500-12-1.500 13z" /><circle cx="9" cy="12" r="2.300" /><circle cx="18" cy="8.500" r="2.300" /><circle cx="27" cy="8.500" r="2.300" /><circle cx="36" cy="12" r="2.300" /><path d="M12.500 33h20v6h-20z" /></>,
  k: <><path d="M21 4h3v3h3v3h-3v4h-3v-4h-3V7h3z" /><path d="M22.500 14c3-3 12-3.500 12 4 0 5-5 8-5.500 13H16c-.500-5-5.500-8-5.500-13 0-7.500 9-7 12-4z" /><path d="M22.500 15v14" fill="none" /><path d="M12.500 33h20v6h-20z" /></>,
};

export function Piece({ piece, className = "" }: { piece: string; className?: string }) {
  const white = sideOf(piece) === "w";
  return (
    <svg viewBox="0 0 45 45" aria-hidden="true" className={`pointer-events-none ${className}`} fill={white ? "#ffffff" : "#26303a"} stroke={white ? "#26303a" : "#e9eef2"} strokeWidth={white ? 1.6 : 1.1} strokeLinejoin="round" strokeLinecap="round">
      {SHAPES[piece.toLowerCase()]}
    </svg>
  );
}

/**
 * The board. Tap a piece, then where it should go. `side` is the colour this person may move now, or null to only look.
 * It shows only legal moves, but that is a help, not the rule: the server checks every move again.
 */
export function ChessBoard({ position, view, side, last, onMove }: { position: Position; view: Side; side: Side | null; last?: { from: number; to: number } | null; onMove?: (m: Move) => void }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const [promote, setPromote] = useState<{ from: number; to: number } | null>(null);
  const mine = side !== null && position.turn === side;
  const moves = useMemo(() => (mine ? legalMoves(position) : []), [position, mine]);
  const checked = useMemo(() => (inCheck(position) ? position.board.indexOf(position.turn === "w" ? "K" : "k") : -1), [position]);
  // A new position forgets a half-made choice.
  const [shown, setShown] = useState(position);
  if (shown !== position) {
    setShown(position);
    setChosen(null);
    setPromote(null);
  }
  const targets = chosen === null ? [] : moves.filter((m) => m.from === chosen);
  const order = Array.from({ length: 64 }, (_, i) => (view === "w" ? i : 63 - i));

  function tap(i: number) {
    if (!mine) return;
    const options = targets.filter((m) => m.to === i);
    if (options.length > 1) return setPromote({ from: chosen!, to: i });
    if (options.length === 1) {
      setChosen(null);
      return onMove?.(options[0]);
    }
    const piece = position.board[i];
    setChosen(piece && sideOf(piece) === side && i !== chosen ? i : null);
  }

  useEffect(() => {
    if (!promote) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setPromote(null);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [promote]);

  return (
    <div className="relative mx-auto w-full max-w-[min(100%,34rem,calc(100dvh-13rem))] min-w-[min(100%,17rem)] select-none">
      <div className="grid aspect-square w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-xl border-2 border-[#3f6b86]" role="group" aria-label="Chess board">
        {order.map((i, n) => {
          const piece = position.board[i];
          const dark = ((i >> 3) + (i & 7)) % 2 === 1;
          const target = targets.some((m) => m.to === i);
          const name = squareName(i);
          const label = `${name}${piece ? `, ${sideOf(piece) === "w" ? "white" : "black"} ${NAMES[piece.toLowerCase()]}` : ""}${target ? ", you can move here" : ""}${checked === i ? ", in check" : ""}`;
          const shade = checked === i ? "bg-[#f08a8a]" : chosen === i ? "bg-[#ffd24d]" : last && (last.from === i || last.to === i) ? (dark ? "bg-[#a9c25f]" : "bg-[#cfe08a]") : dark ? "bg-[#6f9db8]" : "bg-[#e9f1f5]";
          return (
            <button key={i} type="button" aria-label={label} aria-pressed={chosen === i} onClick={() => tap(i)} className={`relative flex items-center justify-center p-0 active:opacity-100 focus-visible:z-10 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-[#c96f0a] ${shade} ${mine ? "cursor-pointer" : "cursor-default"}`}>
              {n % 8 === 0 && <span aria-hidden="true" className={`absolute left-0.5 top-0 text-[9px] font-bold ${dark ? "text-white" : "text-[#3f6b86]"}`}>{name[1]}</span>}
              {n >= 56 && <span aria-hidden="true" className={`absolute bottom-0 right-0.5 text-[9px] font-bold ${dark ? "text-white" : "text-[#3f6b86]"}`}>{name[0]}</span>}
              {piece && <Piece piece={piece} className="h-[92%] w-[92%]" />}
              {target && <span aria-hidden="true" className={piece ? "absolute inset-[4%] rounded-full border-4 border-[#1e9e6b]/80" : "absolute h-[30%] w-[30%] rounded-full bg-[#1e9e6b]/70"} />}
            </button>
          );
        })}
      </div>
      {promote && (
        <div role="dialog" aria-label="Choose a piece for your pawn" className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 rounded-xl bg-black/50">
          <p className="rounded-full bg-surface px-4 py-1 text-sm font-semibold">Your pawn becomes a…</p>
          <div className="flex gap-2 rounded-2xl bg-surface p-3">
            {(["q", "r", "b", "n"] as const).map((p) => (
              <button key={p} type="button" aria-label={NAMES[p]} className="h-14 w-14 rounded-xl bg-[#6f9db8] p-1" onClick={() => { onMove?.({ ...promote, promotion: p }); setPromote(null); setChosen(null); }}>
                <Piece piece={position.turn === "w" ? p.toUpperCase() : p} className="h-full w-full" />
              </button>
            ))}
          </div>
          <button type="button" className="min-h-11 rounded-full bg-surface px-4 text-sm font-semibold" onClick={() => setPromote(null)}>Cancel</button>
        </div>
      )}
    </div>
  );
}

export const lastOf = (uci: string | undefined) => (uci ? { from: "abcdefgh".indexOf(uci[0]) + (8 - Number(uci[1])) * 8, to: "abcdefgh".indexOf(uci[2]) + (8 - Number(uci[3])) * 8 } : null);

/** The moves so far, in pairs, the latest in view. */
export function MoveList({ sans, at, onPick }: { sans: string[]; at?: number; onPick?: (n: number) => void }) {
  const current = at ?? sans.length;
  const item = (n: number) => {
    const text = sans[n - 1];
    if (!text) return <span key={n} />;
    const shade = n === current ? "bg-selected text-on-selected" : "";
    return onPick
      ? <button key={n} type="button" onClick={() => onPick(n)} className={`min-h-8 rounded px-1.5 text-left ${shade}`}>{text}</button>
      : <span key={n} className={`rounded px-1.5 py-0.5 ${shade}`}>{text}</span>;
  };
  if (sans.length === 0) return <p className="text-sm text-ink-faint">No moves yet.</p>;
  return (
    <div ref={(el) => { if (el && at === undefined) el.scrollTop = el.scrollHeight; }} className="max-h-44 overflow-y-auto rounded-xl bg-surface-2 p-2 lg:max-h-72" tabIndex={0} aria-label="Moves so far">
      <ol className="flex flex-col gap-0.5 font-[family-name:var(--font-dm-mono)] text-sm">
        {Array.from({ length: Math.ceil(sans.length / 2) }, (_, i) => (
          <li key={i} className="grid grid-cols-[2.25rem_1fr_1fr] items-center gap-1">
            <span className="text-ink-faint">{i + 1}.</span>
            {item(i * 2 + 1)}
            {item(i * 2 + 2)}
          </li>
        ))}
      </ol>
    </div>
  );
}
export { moveText };
