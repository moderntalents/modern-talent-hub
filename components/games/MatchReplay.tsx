"use client";

import { useMemo, useState } from "react";
import { ChessBoard, MoveList } from "@/components/games/ChessBoard";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { START_FEN, apply, parseFen, parseMove, san, type Move, type Position } from "@/lib/games/chess";

/** Goes through a finished chess game move by move. */
export function ChessReplay({ moves, asBlack }: { moves: string[]; asBlack: boolean }) {
  const steps = useMemo(() => {
    const out: { position: Position; move: Move | null; san: string }[] = [{ position: parseFen(START_FEN), move: null, san: "" }];
    for (const text of moves) {
      const move = parseMove(text);
      const { position } = out[out.length - 1];
      if (!move || !position.board[move.from]) break;
      out.push({ position: apply(position, move), move, san: san(position, move) });
    }
    return out;
  }, [moves]);
  const [at, setAt] = useState(steps.length - 1);
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="flex min-w-0 flex-col gap-3">
        <ChessBoard position={steps[at].position} view={asBlack ? "b" : "w"} side={null} last={steps[at].move} />
        <div className="flex justify-center gap-2">
          <Button compact variant="outline" aria-label="First position" disabled={at === 0} onClick={() => setAt(0)}>⏮</Button>
          <Button compact variant="outline" disabled={at === 0} onClick={() => setAt(at - 1)}>← Back</Button>
          <Button compact variant="outline" disabled={at === steps.length - 1} onClick={() => setAt(at + 1)}>Next →</Button>
          <Button compact variant="outline" aria-label="Last position" disabled={at === steps.length - 1} onClick={() => setAt(steps.length - 1)}>⏭</Button>
        </div>
      </div>
      <Card><MoveList sans={steps.slice(1).map((s) => s.san)} at={at} onPick={setAt} /></Card>
    </div>
  );
}
