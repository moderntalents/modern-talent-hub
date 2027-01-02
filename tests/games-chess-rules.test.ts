// The rules of chess. The position counts ("perft") are the published ones every chess program is checked against: one
// wrong castle, en passant capture, promotion or pin anywhere would give a different number.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  START_FEN, apply, canWinOnTime, claimableDraw, ending, insufficientMaterial, legalMoves, moveText, parseFen, parseMove, perft, play, positionKey, san, squareIndex, toFen,
  type Position,
} from "../lib/games/chess";
import { LEVELS, computerMove, isMatingMove, type Level } from "../lib/games/chess-computer";
import { PUZZLES } from "../lib/games/puzzles";

const after = (fen: string, ...moves: string[]): Position => moves.reduce((p, m) => {
  const next = play(p, parseMove(m)!);
  assert.ok(next, `${m} should be allowed in ${toFen(p)}`);
  return next;
}, parseFen(fen));
const allowed = (fen: string, move: string) => play(parseFen(fen), parseMove(move)!) !== null;

const COUNTS: [string, string, number[]][] = [
  ["the start", START_FEN, [20, 400, 8902]],
  ["castling, pins and captures", "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", [48, 2039, 97862]],
  ["en passant that would expose the king", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", [14, 191, 2812, 43238]],
  ["promotions", "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", [6, 264, 9467]],
  ["promotion with check", "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", [44, 1486, 62379]],
  ["a middle game", "r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10", [46, 2079]],
];
for (const [name, fen, counts] of COUNTS) {
  test(`legal moves match the published counts: ${name}`, () => {
    counts.forEach((n, i) => assert.equal(perft(parseFen(fen), i + 1), n, `${i + 1} moves deep`));
  });
}

test("a position is written and read back the same", () => {
  for (const [, fen] of COUNTS) assert.equal(toFen(parseFen(fen)), fen);
});

test("check must be answered, and a pinned piece can't move", () => {
  assert.ok(!allowed("4k3/8/8/8/8/8/4r3/4K2R w K - 0 1", "h1h2"));
  assert.ok(allowed("4k3/8/8/8/8/8/4r3/4K2R w K - 0 1", "e1e2"));
  assert.ok(!allowed("4k3/8/8/8/4r3/8/4N3/4K3 w - - 0 1", "e2c3"));
});

test("castling: both sides, and not through, out of or into check, nor after the king or rook has moved", () => {
  const ready = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
  assert.equal(toFen(after(ready, "e1g1")), "r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1");
  assert.equal(toFen(after(ready, "e1c1")), "r3k2r/8/8/8/8/8/8/2KR3R b kq - 1 1");
  assert.ok(!allowed("4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1", "e1g1"), "through check");
  assert.ok(!allowed("4r1k1/8/8/8/8/8/8/R3K2R w KQ - 0 1", "e1g1"), "out of check");
  assert.ok(!allowed("4k1r1/8/8/8/8/8/8/R3K2R w KQ - 0 1", "e1g1"), "into check");
  assert.ok(allowed("1r2k3/8/8/8/8/8/8/R3K2R w KQ - 0 1", "e1c1"), "the rook may pass an attacked square");
  const back = after(ready, "h1h2", "a8a7", "h2h1", "a7a8");
  assert.equal(back.castling, "Qk");
  assert.ok(play(back, parseMove("e1g1")!) === null && play(back, parseMove("e1c1")!) !== null);
  assert.equal(after("r3k2r/8/8/8/8/8/6n1/R3K2R b KQkq - 0 1", "g2e1").castling, "KQkq");
  assert.equal(after("4k2r/8/8/8/8/8/8/4K2R w Kk - 0 1", "h1h8").castling, "", "a captured rook can't castle either");
});

test("en passant: only on the very next move", () => {
  const p = after(START_FEN, "e2e4", "a7a6", "e4e5", "d7d5");
  const taken = play(p, parseMove("e5d6")!)!;
  assert.equal(taken.board[squareIndex("d5")!], null);
  const later = after(toFen(p), "a2a3", "a6a5");
  assert.equal(play(later, parseMove("e5d6")!), null);
});

test("promotion: a piece must be chosen, and it may be any of four", () => {
  const fen = "3n4/4P3/8/8/8/k7/8/K7 w - - 0 1";
  assert.ok(!allowed(fen, "e7e8"));
  for (const piece of "qrbn") assert.ok(allowed(fen, `e7e8${piece}`) && allowed(fen, `e7d8${piece}`));
  assert.equal(parseMove("e7e8k"), null);
  assert.ok(!allowed(START_FEN, "e2e4q"));
});

test("checkmate and stalemate end the game", () => {
  const fools = after(START_FEN, "f2f3", "e7e5", "g2g4", "d8h4");
  assert.equal(ending(fools, {}), "checkmate");
  assert.equal(ending(parseFen("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1"), {}), "stalemate");
  assert.equal(ending(parseFen(START_FEN), {}), null);
  // A mate on the 75th move without progress is still a mate.
  assert.equal(ending({ ...fools, halfmove: 150 }, {}), "checkmate");
});

test("draws: bare kings and single pieces, three and five repetitions, fifty and seventy-five moves", () => {
  const board = (fen: string) => insufficientMaterial(parseFen(`${fen} w - - 0 1`).board);
  for (const fen of ["4k3/8/8/8/8/8/8/4K3", "4k3/8/8/8/8/8/8/4KB2", "4k3/8/8/8/8/8/8/4KN2", "2b1k3/8/8/8/8/8/8/4KB2"]) assert.ok(board(fen), fen);
  for (const fen of ["4k3/8/8/8/8/8/8/4KR2", "4k3/8/8/8/8/8/4P3/4K3", "4k3/8/8/8/8/8/8/4KNN1", "4kb2/8/8/8/8/8/8/4KB2", "4kn2/8/8/8/8/8/8/4KB2"]) assert.ok(!board(fen), fen);
  let p = parseFen(START_FEN);
  const seen: Record<string, number> = { [positionKey(p)]: 1 };
  const shuffle = ["g1f3", "g8f6", "f3g1", "f6g8"];
  for (let i = 1; i <= 16; i++) {
    p = play(p, parseMove(shuffle[(i - 1) % 4])!)!;
    seen[positionKey(p)] = (seen[positionKey(p)] ?? 0) + 1;
    if (i === 4) assert.equal(claimableDraw(p, seen), null);
    if (i === 8) assert.equal(claimableDraw(p, seen), "repetition");
    if (i < 16) assert.equal(ending(p, seen), null);
  }
  assert.equal(ending(p, seen), "repetition5");
  const rook = parseFen("4k3/8/8/8/8/8/8/4KR2 w - - 99 80");
  assert.equal(claimableDraw(rook, {}), null);
  assert.equal(claimableDraw({ ...rook, halfmove: 100 }, {}), "moves50");
  assert.equal(ending({ ...rook, halfmove: 149 }, {}), null);
  assert.equal(ending({ ...rook, halfmove: 150 }, {}), "moves75");
});

test("an en passant that can't really be played doesn't make a position different", () => {
  const a = after(START_FEN, "e2e4");
  assert.ok(positionKey(a).endsWith(" -"));
  assert.ok(positionKey(after(START_FEN, "e2e4", "a7a6", "e4e5", "d7d5")).endsWith(" d6"));
});

test("running out of time only loses to someone who could still give checkmate", () => {
  const b = (fen: string) => parseFen(`${fen} w - - 0 1`).board;
  assert.ok(!canWinOnTime(b("4kq2/8/8/8/8/8/8/4K3"), "w"));
  assert.ok(canWinOnTime(b("4kq2/8/8/8/8/8/8/4K3"), "b"));
  assert.ok(canWinOnTime(b("4kp2/8/8/8/8/8/8/4KN2"), "w"));
  assert.ok(!canWinOnTime(b("4kq2/8/8/8/8/8/8/4KN2"), "w"));
  assert.ok(!canWinOnTime(b("4kr2/8/8/8/8/8/8/4KB2"), "w"));
  assert.ok(canWinOnTime(b("4k3/8/8/8/8/8/4P3/4K3"), "w"));
});

test("moves are written down the usual way", () => {
  const w = (fen: string, move: string) => san(parseFen(fen), parseMove(move)!);
  assert.equal(w(START_FEN, "g1f3"), "Nf3");
  assert.equal(w("4k3/8/8/8/8/8/4K3/R6R w - - 0 1", "a1d1"), "Rad1");
  assert.equal(w("R7/7k/8/8/8/8/4K3/R7 w - - 0 1", "a1a5"), "R1a5");
  assert.equal(w("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", "e1c1"), "O-O-O");
  assert.equal(w("3n3k/4P3/8/8/8/8/8/K7 w - - 0 1", "e7d8q"), "exd8=Q+");
  assert.equal(san(after(START_FEN, "f2f3", "e7e5", "g2g4"), parseMove("d8h4")!), "Qh4#");
});

test("nonsense isn't a move", () => {
  for (const bad of ["", "e2", "e2e9", "i1a1", "e2e4 ", null, 7, {}, "e2e4qq"]) assert.equal(parseMove(bad), null);
});

test("the practice opponent always plays by the rules, takes a free queen and finds a mate", () => {
  const seeded = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (const level of Object.keys(LEVELS) as Level[]) {
    let p = parseFen(START_FEN);
    const random = seeded(7);
    for (let i = 0; i < { easy: 30, medium: 8, hard: 3 }[level]; i++) {
      const m = computerMove(p, level, random);
      if (!m) break;
      assert.ok(play(p, m), `${level}: ${moveText(m)}`);
      p = apply(p, m);
    }
  }
  assert.equal(moveText(computerMove(parseFen("3qk3/8/8/8/8/8/8/3RK3 w - - 0 1"), "medium")!), "d1d8");
  const mate = parseFen("6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1");
  assert.equal(moveText(computerMove(mate, "hard")!), "a1a8");
  assert.equal(computerMove(parseFen("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1"), "easy"), null);
});

test("every puzzle has exactly one first move that solves it, in the number of moves it says and no fewer", () => {
  assert.ok(PUZZLES.length >= 12);
  assert.equal(new Set(PUZZLES.map((p) => p.id)).size, PUZZLES.length);
  assert.equal(new Set(PUZZLES.map((p) => p.fen)).size, PUZZLES.length);
  for (const z of PUZZLES) {
    const p = parseFen(z.fen);
    const moves = legalMoves(p);
    assert.equal(moves.filter((m) => isMatingMove(p, m, z.mateIn)).length, 1, z.id);
    if (z.mateIn > 1) assert.ok(!moves.some((m) => isMatingMove(p, m, z.mateIn - 1)), `${z.id} can be solved faster`);
  }
});
