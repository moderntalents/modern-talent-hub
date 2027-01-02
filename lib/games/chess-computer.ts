// The practice opponent. It runs in the student's own browser, so it costs nothing and works without a second player.

import { apply, inCheck, legalMoves, other, sideOf, type Move, type Position, type Side } from "@/lib/games/chess";

const VALUE: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const MATE = 100_000;

/** Small rewards for sensible squares: centre pawns and pieces, castled kings while there are still queens. */
function placeBonus(kind: string, i: number, white: boolean, queens: boolean): number {
  const row = white ? i >> 3 : 7 - (i >> 3); // 0 is the far side
  const file = i & 7;
  const centre = 3.5 - Math.max(Math.abs(file - 3.5), Math.abs((i >> 3) - 3.5));
  if (kind === "p") return (6 - row) * 6 + (file > 1 && file < 6 ? (6 - row) * 4 : 0) + (row === 1 ? 50 : 0);
  if (kind === "n") return centre * 14 - (row === 7 ? 15 : 0);
  if (kind === "b") return centre * 8 - (row === 7 ? 12 : 0);
  if (kind === "q") return centre * 3;
  if (kind === "r") return row === 1 ? 20 : 0;
  return queens ? (row === 7 && (file >= 6 || file <= 2) ? 30 : -centre * 15 - (7 - row) * 10) : centre * 10;
}

/** How good the position is for the side whose turn it is, in hundredths of a pawn. */
export function evaluate(p: Position): number {
  const queens = p.board.includes("q") || p.board.includes("Q");
  let score = 0;
  p.board.forEach((piece, i) => {
    if (!piece) return;
    const kind = piece.toLowerCase();
    const white = sideOf(piece) === "w";
    const worth = VALUE[kind] + placeBonus(kind, i, white, queens);
    score += white ? worth : -worth;
  });
  return p.turn === "w" ? score : -score;
}

const gain = (p: Position, m: Move) => {
  const target = p.board[m.to];
  return (target ? 10 * VALUE[target.toLowerCase()] - VALUE[p.board[m.from]!.toLowerCase()] : 0) + (m.promotion === "q" ? 9000 : 0);
};
const ordered = (p: Position, moves: Move[]) => moves.map((m) => [gain(p, m), m] as const).sort((a, b) => b[0] - a[0]).map(([, m]) => m);

class OutOfTime extends Error {}

function search(p: Position, depth: number, alpha: number, beta: number, ply: number, until: number): number {
  if (Date.now() > until) throw new OutOfTime();
  const moves = legalMoves(p);
  if (moves.length === 0) return inCheck(p) ? -MATE + ply : 0;
  if (p.halfmove >= 100) return 0;
  const quiet = depth <= 0;
  let best = -Infinity;
  if (quiet) {
    // Only captures from here on, so that it never stops halfway through an exchange.
    best = evaluate(p);
    if (best >= beta || depth <= -4) return best;
    alpha = Math.max(alpha, best);
  }
  for (const m of ordered(p, quiet ? moves.filter((x) => p.board[x.to] || x.promotion === "q") : moves)) {
    const score = -search(apply(p, m), depth - 1, -beta, -alpha, ply + 1, until);
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

export const LEVELS = { easy: "Easy", medium: "Medium", hard: "Hard" } as const;
export type Level = keyof typeof LEVELS;
const SETTINGS: Record<Level, { depth: number; ms: number; slack: number }> = {
  easy: { depth: 1, ms: 300, slack: 160 }, // picks anything within about a pawn and a half of the best
  medium: { depth: 2, ms: 700, slack: 30 },
  hard: { depth: 4, ms: 1500, slack: 0 },
};

/** The computer's move, or null when the game is over. */
export function computerMove(p: Position, level: Level, random: () => number = Math.random): Move | null {
  const moves = ordered(p, legalMoves(p));
  if (moves.length === 0) return null;
  const { depth, ms, slack } = SETTINGS[level];
  const until = Date.now() + ms;
  let scored = moves.map((m) => ({ m, score: 0 }));
  try {
    for (let d = 1; d <= depth; d++) {
      const round: typeof scored = [];
      let alpha = -Infinity;
      for (const { m } of scored) {
        const score = -search(apply(p, m), d - 1, -Infinity, -(alpha === -Infinity ? -Infinity : alpha - slack), 1, until);
        alpha = Math.max(alpha, score);
        round.push({ m, score });
      }
      scored = round.sort((a, b) => b.score - a.score);
    }
  } catch (err) {
    if (!(err instanceof OutOfTime)) throw err; // out of time: use the last complete round
  }
  const good = scored.filter((s) => s.score >= scored[0].score - slack);
  return good[Math.floor(random() * (slack ? good.length : 1))].m;
}

/** Whether the side to move can force checkmate within `moves` of its own moves. Used to check the puzzles. */
export function forcesMate(p: Position, moves: number): boolean {
  return legalMoves(p).some((m) => isMatingMove(p, m, moves));
}
export function isMatingMove(p: Position, m: Move, moves: number): boolean {
  const next = apply(p, m);
  const replies = legalMoves(next);
  if (replies.length === 0) return inCheck(next);
  return moves > 1 && replies.every((r) => forcesMate(apply(next, r), moves - 1));
}

export const sideName = (side: Side) => (side === "w" ? "White" : "Black");
export { other };
