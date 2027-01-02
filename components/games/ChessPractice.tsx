"use client";

import { useEffect, useMemo, useState } from "react";
import { ChessBoard, MoveList } from "@/components/games/ChessBoard";
import { Button } from "@/components/ui/Button";
import { Card, Field, Select } from "@/components/ui/Card";
import { START_FEN, apply, claimableDraw, ending, parseFen, positionKey, san, toFen, type Move, type Side } from "@/lib/games/chess";
import { LEVELS, computerMove, type Level } from "@/lib/games/chess-computer";

interface Turn { fen: string; san: string; move: Move }

/** A game against the computer. It runs on this device only, and isn't saved or counted. */
export function ChessPractice() {
  const [level, setLevel] = useState<Level>("easy");
  const [side, setSide] = useState<Side>("w");
  const [turns, setTurns] = useState<Turn[]>([]);
  const fen = turns.at(-1)?.fen ?? START_FEN;
  const position = useMemo(() => parseFen(fen), [fen]);
  const over = useMemo(() => {
    const seen: Record<string, number> = {};
    for (const f of [START_FEN, ...turns.map((t) => t.fen)]) {
      const key = positionKey(parseFen(f));
      seen[key] = (seen[key] ?? 0) + 1;
    }
    return ending(position, seen) ?? claimableDraw(position, seen);
  }, [position, turns]);
  const thinking = !over && position.turn !== side;

  useEffect(() => {
    if (!thinking) return;
    const timer = setTimeout(() => {
      const move = computerMove(position, level);
      if (move) setTurns((t) => [...t, { fen: toFen(apply(position, move)), san: san(position, move), move }]);
    }, 350); // the board shows the student's own move first
    return () => clearTimeout(timer);
  }, [thinking, position, level]);

  const words = !over ? (thinking ? "The computer is thinking…" : "Your turn") : over === "checkmate" ? (position.turn === side ? "Checkmate. The computer won: try again!" : "Checkmate. You won! 🎉") : "The game is a draw.";
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="flex min-w-0 flex-col gap-2">
        <ChessBoard position={position} view={side} side={over || thinking ? null : side} last={turns.at(-1)?.move} onMove={(move) => setTurns([...turns, { fen: toFen(apply(position, move)), san: san(position, move), move }])} />
        <p role="status" className="text-center text-sm font-semibold">{words}</p>
      </div>
      <Card className="flex flex-col gap-3">
        <Field label="How strong?" htmlFor="level">
          <Select id="level" value={level} onChange={(e) => setLevel(e.target.value as Level)}>{Object.entries(LEVELS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</Select>
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button compact onClick={() => setTurns([])}>New game</Button>
          <Button compact variant="outline" disabled={thinking || turns.length < 2} onClick={() => setTurns(turns.slice(0, position.turn === side ? -2 : -1))}>Take back</Button>
          <Button compact variant="outline" onClick={() => { setSide(side === "w" ? "b" : "w"); setTurns([]); }}>Play {side === "w" ? "Black" : "White"}</Button>
        </div>
        <MoveList sans={turns.map((t) => t.san)} />
      </Card>
    </div>
  );
}
