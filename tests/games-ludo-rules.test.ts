// The rules of Ludo, and the referee that runs the clocks, turns and results of both games.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { HOME, YARD, autoToken, isSafe, landing, leave, movable, move, newLudo, placings, roll, startSquare, trackSquare, type LudoPosition } from "../lib/games/ludo";
import { LUDO_TURN_SECONDS, act, clocksAt, forScreen, nextDeadline, onTime, startMatch, type Action, type ChessState, type LudoState, type MatchState, type Step } from "../lib/games/referee";

const table = (tokens: Record<number, number[]>, turn = 0, more: Partial<LudoPosition> = {}): LudoPosition => ({ ...newLudo(Object.keys(tokens).map(Number), turn), tokens, ...more });
const rolled = (p: LudoPosition, die: number) => roll(p, die)!.position;

describe("Ludo", () => {
  test("the board: four starts, four stars, and everyone's own 51 squares", () => {
    assert.deepEqual(Array.from({ length: 52 }, (_, i) => i).filter(isSafe), [0, 8, 13, 21, 26, 34, 39, 47]);
    for (let seat = 0; seat < 4; seat++) {
      assert.equal(trackSquare(seat, 1), startSquare(seat));
      assert.equal(new Set(Array.from({ length: 51 }, (_, i) => trackSquare(seat, i + 1))).size, 51);
      for (const place of [YARD, 52, 56, HOME]) assert.equal(trackSquare(seat, place), null);
    }
  });
  test("only a 6 brings a token out, and a 6 gives another roll", () => {
    const start = newLudo([0, 2]);
    for (let die = 1; die <= 5; die++) assert.deepEqual([roll(start, die)!.event, rolled(start, die).turn], [{ kind: "roll", seat: 0, die, result: "no_move" }, 2]);
    const six = rolled(start, 6);
    assert.deepEqual(movable(six), [0, 1, 2, 3]);
    assert.equal(roll(six, 3), null, "can't roll again before moving");
    const out = move(six, 1)!.position;
    assert.deepEqual([out.tokens[0], out.turn, out.die, out.sixes], [[0, 1, 0, 0], 0, null, 1]);
  });
  test("an ordinary move passes the turn, in order and round again", () => {
    let p = table({ 0: [1, 0, 0, 0], 1: [1, 0, 0, 0], 3: [1, 0, 0, 0] });
    for (const next of [1, 3, 0]) {
      p = move(rolled(p, 2), 0)!.position;
      assert.equal(p.turn, next);
    }
    assert.deepEqual([p.tokens[0][0], p.tokens[1][0], p.tokens[3][0]], [3, 3, 3]);
  });
  test("three 6s in a row: the third isn't played and the turn passes", () => {
    let p = table({ 0: [1, 0, 0, 0], 1: [0, 0, 0, 0] });
    p = move(rolled(p, 6), 0)!.position;
    p = move(rolled(p, 6), 0)!.position;
    const third = roll(p, 6)!;
    assert.deepEqual([third.event.kind === "roll" && third.event.result, third.position.turn, third.position.tokens[0][0]], ["three_sixes", 1, 13]);
    assert.equal(third.position.sixes, 0);
  });
  test("capturing sends a token back to its yard and gives another roll", () => {
    // Seat 1's place 5 is track square 17; seat 0 reaches it at place 18.
    const m = move(rolled(table({ 0: [15, 0, 0, 0], 1: [5, 9, 0, 0] }), 3), 0)!;
    assert.deepEqual(m.event, { kind: "move", seat: 0, token: 0, from: 15, to: 18, captured: [{ seat: 1, token: 0 }], again: true });
    assert.deepEqual([m.position.tokens[1], m.position.turn], [[0, 9, 0, 0], 0]);
  });
  test("no capture on a safe square, where anyone may stand together", () => {
    const m = move(rolled(table({ 0: [11, 0, 0, 0], 1: [1, 1, 0, 0] }), 3), 0)!; // square 13: seat 1's start
    assert.deepEqual([m.position.tokens[0][0], m.position.tokens[1], m.position.turn], [14, [1, 1, 0, 0], 1]);
  });
  test("a block can be passed but not landed on", () => {
    const p = table({ 0: [15, 2, 0, 0], 1: [5, 5, 0, 0] });
    assert.deepEqual(movable(rolled(p, 3)), [1]);
    assert.equal(landing(p, 0, 0, 4), 19);
  });
  test("home needs the exact number, and reaching it gives another roll", () => {
    const p = table({ 0: [54, 0, 0, 0], 1: [0, 0, 0, 0] });
    assert.equal(roll(p, 4)!.position.turn, 1);
    const m = move(rolled(p, 3), 0)!;
    assert.deepEqual([m.position.tokens[0][0], m.position.turn, m.position.finished], [HOME, 0, []]);
    assert.equal(landing(m.position, 0, 0, 1), null);
  });
  test("the last token home finishes the player; the others play on for second place", () => {
    const p = table({ 0: [57, 57, 57, 56], 1: [0, 0, 0, 0], 2: [0, 0, 0, 0] });
    const m = move(rolled(p, 1), 3)!.position;
    assert.deepEqual([m.finished, m.turn], [[0], 1]);
    assert.equal(roll(m, 3)!.position.turn, 2);
    assert.equal(roll(roll(m, 3)!.position, 3)!.position.turn, 1, "the finished player is skipped");
  });
  test("leaving clears the board, passes the turn and puts that player last", () => {
    const p = leave(table({ 0: [5, 5, 0, 0], 1: [1, 0, 0, 0], 2: [1, 0, 0, 0] }), 0);
    assert.deepEqual([p.tokens[0], p.turn, p.out], [[0, 0, 0, 0], 1, [0]]);
    assert.deepEqual(placings(leave(p, 2)), [1, 2, 0]);
    assert.equal(leave(p, 0), p);
  });
  test("dice that aren't dice, and tokens that aren't tokens, are refused", () => {
    const p = newLudo([0, 1]);
    for (const die of [0, 7, 2.5, NaN]) assert.equal(roll(p, die), null);
    for (const token of [-1, 4, 0.5, NaN]) assert.equal(move(rolled(p, 6), token), null);
    assert.equal(move(p, 0), null, "no moving before rolling");
  });
  test("when time runs out after a roll, getting home and capturing come first", () => {
    assert.equal(autoToken({ ...table({ 0: [54, 20, 0, 0], 1: [0, 0, 0, 0] }), die: 3 }), 0);
    assert.equal(autoToken({ ...table({ 0: [30, 15, 0, 0], 1: [5, 0, 0, 0] }), die: 3 }), 1);
  });
  test("500 whole games with 2 to 4 players: always legal, never stuck, always a winner", () => {
    let s = 42;
    const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let g = 0; g < 500; g++) {
      const seats = [[0, 2], [0, 1, 2], [0, 1, 2, 3]][g % 3];
      let state: MatchState = startMatch("ludo", seats, {}, 0, g + 1);
      let step: Step = { state };
      for (let turns = 0; !step.result; turns++) {
        if (turns >= 5000) assert.fail("stuck");
        const p: LudoPosition = (state as LudoState).position;
        const options = movable(p);
        const action: Action = p.die === null ? { type: "roll" } : { type: "token", token: options[Math.floor(random() * options.length)] };
        const next = act(state, p.turn, action, 0, () => 1 + Math.floor(random() * 6));
        if ("error" in next) return assert.fail(next.error);
        step = next;
        state = step.state;
        const now = (state as LudoState).position;
        if (!seats.every((seat) => now.tokens[seat].every((place) => place >= 0 && place <= HOME))) assert.fail("a token off the board");
      }
      assert.equal(step.result.reason, "all_home");
      assert.deepEqual(step.result.players.map((x) => x.place), seats.map((_, i) => i + 1));
      assert.equal(step.result.players.filter((x) => x.outcome === "win").length, 1);
    }
  });
});

const five = () => 5;
const ok = (r: Step | { error: string }): Step => {
  assert.ok(!("error" in r), JSON.stringify(r));
  return r;
};
const error = (r: Step | { error: string }) => ("error" in r ? r.error : "(allowed)");

describe("the referee", () => {
  const T = 1_000_000;
  const chess = (clock = "5+0") => startMatch("chess", [0, 1], { clock }, T, 1) as ChessState;
  const plays = (s: MatchState, moves: string[], each = 1000): Step => {
    let step: Step = { state: s };
    let now = T;
    moves.forEach((m, i) => (step = ok(act(step.state, i % 2, { type: "move", move: m }, (now += each), five))));
    return step;
  };

  test("chess: turns, whose piece, and illegal moves", () => {
    const s = chess();
    assert.match(error(act(s, 1, { type: "move", move: "e7e5" }, T, five)), /isn't your turn/);
    assert.match(error(act(s, 0, { type: "move", move: "e2e5" }, T, five)), /isn't allowed/);
    assert.match(error(act(s, 0, { type: "move", move: "<script>" }, T, five)), /isn't allowed/);
    assert.match(error(act(s, 2, { type: "resign" }, T, five)), /not playing/);
    assert.match(error(act(s, 0, { type: "roll" }, T, five)), /chess/);
  });
  test("chess: the clock runs for the side to move, and the extra seconds are added after each move", () => {
    const s = plays(chess("10+5"), ["e2e4", "e7e5"], 7000).state as ChessState;
    assert.deepEqual(s.left, { w: 598_000, b: 598_000 });
    assert.deepEqual(clocksAt(s, s.at + 8000), { w: 590_000, b: 598_000 });
    assert.equal(nextDeadline(s), s.at + 598_000);
  });
  test("chess: checkmate, and who won", () => {
    const end = plays(chess(), ["f2f3", "e7e5", "g2g4", "d8h4"]);
    assert.deepEqual(end.result, { reason: "checkmate", players: [{ seat: 0, outcome: "loss", place: 2 }, { seat: 1, outcome: "win", place: 1 }] });
    assert.equal((end.state as ChessState).moves.at(-1)!.san, "Qh4#");
  });
  test("chess: out of time loses, and a late move is refused by the clock", () => {
    const s = chess();
    assert.equal(onTime(s, T + 299_999), null);
    assert.equal(onTime(s, T + 300_000)!.result!.reason, "time");
    const late = ok(act(s, 0, { type: "move", move: "e2e4" }, T + 300_001, five));
    assert.deepEqual([late.result!.reason, late.result!.players.find((p) => p.outcome === "win")!.seat, (late.state as ChessState).moves.length], ["time", 1, 0]);
  });
  test("chess: out of time against a bare king is a draw", () => {
    const s = { ...chess(), fen: "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1" };
    assert.deepEqual([onTime(s, T + 300_000)!.result!.reason, onTime(s, T + 300_000)!.result!.players[0].outcome], ["time_material", "draw"]);
  });
  test("chess: offering, answering and repeating a draw offer", () => {
    assert.match(error(act(chess(), 0, { type: "offer_draw" }, T, five)), /after the first moves/);
    const s = plays(chess(), ["e2e4", "e7e5"]).state;
    const offered = ok(act(s, 0, { type: "offer_draw" }, T + 3000, five)).state;
    assert.match(error(act(offered, 0, { type: "answer_draw", accept: true }, T + 3000, five)), /no draw offer/);
    assert.equal(ok(act(offered, 1, { type: "answer_draw", accept: true }, T + 3000, five)).result!.reason, "agreed");
    const refused = ok(act(offered, 1, { type: "answer_draw", accept: false }, T + 3000, five)).state;
    assert.match(error(act(refused, 0, { type: "offer_draw" }, T + 3000, five)), /again after/);
    assert.equal(ok(act(offered, 1, { type: "offer_draw" }, T + 3000, five)).result!.reason, "agreed");
    // The offer stays while the player who made it moves, and goes when the other one moves.
    const moved = ok(act(offered, 0, { type: "move", move: "g1f3" }, T + 3000, five)).state;
    assert.equal((moved as ChessState).offer, 0);
    assert.equal((ok(act(moved, 1, { type: "move", move: "b8c6" }, T + 4000, five)).state as ChessState).offer, null);
  });
  test("chess: a draw by repetition is claimed on your own turn only", () => {
    const back = ["g1f3", "g8f6", "f3g1", "f6g8"];
    const s = plays(chess(), [...back, ...back]).state;
    assert.equal((forScreen(s) as { claim: string }).claim, "repetition");
    assert.match(error(act(s, 1, { type: "claim_draw" }, T + 9000, five)), /own turn/);
    assert.equal(ok(act(s, 0, { type: "claim_draw" }, T + 9000, five)).result!.reason, "repetition");
    assert.match(error(act(chess(), 0, { type: "claim_draw" }, T, five)), /can't be claimed/);
  });
  test("chess: resigning, and colours change for the rematch", () => {
    assert.equal(ok(act(chess(), 0, { type: "resign" }, T, five)).result!.players[1].outcome, "win");
    const again = startMatch("chess", [0, 1], {}, T, 2) as ChessState;
    assert.deepEqual([again.w, again.b, again.clock], [1, 0, "10+5"]);
  });

  const turn = LUDO_TURN_SECONDS * 1000;
  test("Ludo: the server's dice are used, not anything the player says", () => {
    const s = startMatch("ludo", [0, 1], {}, T, 1);
    const r = ok(act(s, 0, { type: "roll", die: 6 } as Action, T, () => 2)).state as LudoState;
    assert.deepEqual([r.recent, r.position.turn, r.log], [[{ kind: "roll", seat: 0, die: 2, result: "no_move" }], 1, ["0r2"]]);
    assert.match(error(act(s, 1, { type: "roll" }, T, five)), /isn't your turn/);
    assert.match(error(act(s, 0, { type: "token", token: 0 }, T, five)), /can't move/);
    assert.match(error(act(s, 0, { type: "offer_draw" }, T, five)), /Ludo/);
    const six = ok(act(s, 0, { type: "roll" }, T, () => 6)).state;
    assert.match(error(act(six, 0, { type: "roll" }, T, five)), /Choose a token/);
  });
  test("Ludo: a missed turn passes, a number already rolled is played, and coming back is enough to stay in", () => {
    const s = startMatch("ludo", [0, 1], {}, T, 1);
    assert.equal(onTime(s, T + turn - 1), null);
    const missed = onTime(s, T + turn)!.state as LudoState;
    assert.deepEqual([missed.position.turn, missed.missed, missed.deadline], [1, { 0: 1 }, T + 2 * turn]);
    const six = ok(act(s, 0, { type: "roll" }, T, () => 6)).state;
    const auto = onTime(six, T + turn)!.state as LudoState;
    assert.deepEqual([auto.position.tokens[0], auto.position.turn], [[1, 0, 0, 0], 1]);
    const two = onTime(ok(act(missed, 1, { type: "roll" }, T + turn, () => 2)).state, T + 2 * turn)!.state as LudoState;
    assert.equal(two.missed[0], 2);
    const back = ok(act(ok(act(two, 1, { type: "roll" }, T + 2 * turn, () => 2)).state, 0, { type: "roll" }, T + 2 * turn, () => 2)).state as LudoState;
    assert.equal(back.missed[0], 0);
  });
  test("Ludo: three missed turns in a row and the player is out; the other wins", () => {
    let step: Step = { state: startMatch("ludo", [0, 1], {}, T, 1) };
    let now = T;
    for (let i = 0; i < 3; i++) {
      now += turn;
      step = onTime(step.state, now)!;
      if (!step.result) step = ok(act(step.state, 1, { type: "roll" }, now, () => 2));
    }
    assert.deepEqual(step.result, { reason: "left", players: [{ seat: 1, outcome: "win", place: 1 }, { seat: 0, outcome: "loss", place: 2 }] });
  });
  test("Ludo: when everybody has gone, nobody wins", () => {
    const end = onTime(startMatch("ludo", [0, 1, 2], {}, T, 1), T + 1000 * turn)!;
    assert.equal(end.result!.reason, "abandoned");
    assert.ok(end.result!.players.every((p) => p.outcome === "draw"));
  });
  test("Ludo: leaving out of turn doesn't touch the clock of the player to move", () => {
    const s = startMatch("ludo", [0, 1, 2], {}, T, 1);
    const left = ok(act(s, 2, { type: "resign" }, T + 5000, five)).state as LudoState;
    assert.deepEqual([left.deadline, left.position.turn, left.position.out], [T + turn, 0, [2]]);
    assert.match(error(act(left, 2, { type: "resign" }, T + 5000, five)), /already left/);
    assert.equal(ok(act(left, 1, { type: "resign" }, T + 5000, five)).result!.reason, "left");
  });
  test("the bookkeeping stays on the server", () => {
    assert.ok(!("log" in forScreen(startMatch("ludo", [0, 1], {}, T, 1))));
    assert.ok(!("seen" in forScreen(chess())));
  });
});
