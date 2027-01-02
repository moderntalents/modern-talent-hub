"use client";

import { useEffect, useMemo, useState } from "react";
import { ChessBoard } from "@/components/games/ChessBoard";
import { Button } from "@/components/ui/Button";
import { Badge, Card } from "@/components/ui/Card";
import { apply, inCheck, legalMoves, parseFen, toFen, type Move } from "@/lib/games/chess";
import { isMatingMove, sideName } from "@/lib/games/chess-computer";
import { PUZZLES } from "@/lib/games/puzzles";

const STORE = "mth-chess-puzzles";

/** Puzzles solved on this device are remembered on this device only. */
export function ChessPuzzles() {
  const [n, setN] = useState(0);
  const puzzle = PUZZLES[n];
  const [fen, setFen] = useState(puzzle.fen);
  const [left, setLeft] = useState<number>(puzzle.mateIn);
  const [last, setLast] = useState<Move | null>(null);
  const [say, setSay] = useState<{ tone: "right" | "wrong" | "hint"; text: string } | null>(null);
  const [solved, setSolved] = useState<string[]>([]);
  const position = useMemo(() => parseFen(fen), [fen]);
  const side = useMemo(() => parseFen(puzzle.fen).turn, [puzzle]);
  const done = left === 0;

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const saved: unknown = JSON.parse(localStorage.getItem(STORE) ?? "[]");
        if (Array.isArray(saved)) setSolved(saved.filter((x): x is string => typeof x === "string"));
      } catch { /* private browsing: start afresh */ }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const open = (i: number) => {
    setN(i);
    setFen(PUZZLES[i].fen);
    setLeft(PUZZLES[i].mateIn);
    setLast(null);
    setSay(null);
  };
  const move = (m: Move) => {
    if (!isMatingMove(position, m, left)) return setSay({ tone: "wrong", text: "Not that one. The king can still escape. Try again." });
    const next = apply(position, m);
    setLast(m);
    if (legalMoves(next).length === 0 && inCheck(next)) {
      setFen(toFen(next));
      setLeft(0);
      setSay({ tone: "right", text: "Checkmate! Well done. 🎉" });
      const all = [...new Set([...solved, puzzle.id])];
      setSolved(all);
      try { localStorage.setItem(STORE, JSON.stringify(all)); } catch { /* not remembered, no harm */ }
      return;
    }
    // The other side's reply: whichever holds out longest, and they all lose.
    const reply = legalMoves(next)[0];
    setSay({ tone: "right", text: "Right! Now finish it." });
    setFen(toFen(next));
    setTimeout(() => { setFen(toFen(apply(next, reply))); setLast(reply); setLeft(left - 1); }, 600);
  };
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-head text-base font-bold">{n + 1}. {puzzle.title}</h2>
          <Badge>{sideName(side)} to move: checkmate in {puzzle.mateIn}</Badge>
        </div>
        <ChessBoard position={position} view={side} side={done ? null : side} last={last} onMove={move} />
        {say && <p role="status" className={`text-center text-sm font-semibold ${say.tone === "right" ? "text-[var(--success-text)]" : say.tone === "wrong" ? "text-[var(--danger-text)]" : "text-ink-soft"}`}>{say.text}</p>}
        <div className="flex flex-wrap justify-center gap-2">
          {done ? <Button onClick={() => open((n + 1) % PUZZLES.length)}>Next puzzle</Button> : <Button variant="outline" onClick={() => setSay({ tone: "hint", text: `💡 ${puzzle.hint}` })}>Hint</Button>}
          <Button variant="outline" onClick={() => open(n)}>Start again</Button>
        </div>
      </div>
      <Card>
        <p className="mb-2 text-sm font-semibold">Solved {solved.filter((id) => PUZZLES.some((p) => p.id === id)).length} of {PUZZLES.length}</p>
        <div className="grid grid-cols-5 gap-2">
          {PUZZLES.map((p, i) => <button key={p.id} type="button" onClick={() => open(i)} aria-label={`Puzzle ${i + 1}${solved.includes(p.id) ? ", solved" : ""}`} aria-current={i === n} className={`min-h-11 rounded-xl border text-sm font-semibold ${i === n ? "border-transparent bg-selected text-on-selected" : solved.includes(p.id) ? "border-line bg-success-tint text-[var(--success-text)]" : "border-line"}`}>{solved.includes(p.id) ? "✓" : i + 1}</button>)}
        </div>
      </Card>
    </div>
  );
}
