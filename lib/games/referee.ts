// The referee: everything that can happen in a match, for both games. Pure functions: the server gives it the time and a
// dice roller, saves what comes back, and sends it to the players. Nothing a browser says is taken on trust: it only ever
// names a move, and the move is checked here.

import {
  START_FEN, apply, canWinOnTime, claimableDraw, ending, legalMoves, other, parseFen, parseMove, positionKey, san, toFen, moveText,
  type Ending, type Side,
} from "@/lib/games/chess";
import { autoToken, isOver, leave, move, newLudo, passTurn, placings, roll, type LudoEvent, type LudoPosition } from "@/lib/games/ludo";

export type GameKind = "chess" | "ludo";

// ---- Chess clocks ----

export const CLOCKS = {
  "5+0": { label: "5 minutes each", base: 300, inc: 0 },
  "10+5": { label: "10 minutes each, 5 seconds more per move", base: 600, inc: 5 },
  "15+10": { label: "15 minutes each, 10 seconds more per move", base: 900, inc: 10 },
  "30+0": { label: "30 minutes each", base: 1800, inc: 0 },
  "60+0": { label: "1 hour each (slow game)", base: 3600, inc: 0 },
} as const;
export type ClockName = keyof typeof CLOCKS;
export const isClock = (x: unknown): x is ClockName => typeof x === "string" && Object.hasOwn(CLOCKS, x);

/** Seconds for each roll or move in Ludo, and the missed turns in a row after which a player is out. */
export const LUDO_TURN_SECONDS = 40;
export const LUDO_MISSES = 3;

// ---- What is saved ----

export interface ChessState {
  game: "chess";
  clock: ClockName;
  /** Which seat plays which colour. */
  w: number;
  b: number;
  fen: string;
  moves: { san: string; uci: string }[];
  seen: Record<string, number>;
  /** Milliseconds left at the moment `at`, when the clock of the side to move started running. */
  left: { w: number; b: number };
  at: number;
  /** The seat that has offered a draw, and the move count at each seat's last offer, so offers can't be repeated to annoy. */
  offer: number | null;
  offered: Record<number, number>;
}
export interface LudoState {
  game: "ludo";
  position: LudoPosition;
  /** When the player to move runs out of time. */
  deadline: number;
  missed: Record<number, number>;
  /** The latest things that happened, for the screen, and how many there have been in all. */
  recent: LudoEvent[];
  count: number;
  /** The whole match in short form: "0r6" seat 0 rolled 6, "0m2>1x3.0" seat 0 moved token 2 to place 1 and captured seat 3's token 0. */
  log: string[];
}
export type MatchState = ChessState | LudoState;

export type Reason = Ending | "resigned" | "time" | "time_material" | "agreed" | "repetition" | "moves50" | "left" | "all_home" | "abandoned";
export interface MatchResult {
  reason: Reason;
  players: { seat: number; outcome: "win" | "loss" | "draw"; place: number }[];
}
export interface Step {
  state: MatchState;
  result?: MatchResult;
}
export type Action =
  | { type: "move"; move: string }
  | { type: "resign" }
  | { type: "offer_draw" }
  | { type: "answer_draw"; accept: boolean }
  | { type: "claim_draw" }
  | { type: "roll" }
  | { type: "token"; token: number };

const refuse = (message: string) => ({ error: message }) as const;

/** Starts a match. `round` counts the matches in the room, so that colours and the first turn take turns. */
export function startMatch(game: GameKind, seats: number[], options: { clock?: unknown }, now: number, round: number): MatchState {
  const sorted = [...seats].sort((a, b) => a - b);
  if (game === "chess") {
    const clock: ClockName = isClock(options.clock) ? options.clock : "10+5";
    const position = parseFen(START_FEN);
    const ms = CLOCKS[clock].base * 1000;
    const [first, second] = round % 2 === 1 ? sorted : [sorted[1], sorted[0]];
    return { game, clock, w: first, b: second, fen: START_FEN, moves: [], seen: { [positionKey(position)]: 1 }, left: { w: ms, b: ms }, at: now, offer: null, offered: {} };
  }
  return {
    game, position: newLudo(sorted, sorted[(round - 1) % sorted.length]), deadline: now + LUDO_TURN_SECONDS * 1000,
    missed: {}, recent: [], count: 0, log: [],
  };
}

// ---- Chess ----

const sideOfSeat = (s: ChessState, seat: number): Side | null => (seat === s.w ? "w" : seat === s.b ? "b" : null);

function chessResult(s: ChessState, reason: Reason, winner: Side | null): MatchResult {
  return {
    reason,
    players: (["w", "b"] as const).map((side) => ({
      seat: s[side], outcome: winner === null ? "draw" : side === winner ? "win" : "loss", place: winner === null || side === winner ? 1 : 2,
    })),
  };
}

/** What each clock shows at `now`. */
export function clocksAt(s: Pick<ChessState, "fen" | "left" | "at">, now: number): { w: number; b: number } {
  const turn = s.fen.split(" ")[1] as Side;
  return { ...s.left, [turn]: Math.max(0, s.left[turn] - Math.max(0, now - s.at)) };
}

function chessTime(s: ChessState, now: number): Step | null {
  const p = parseFen(s.fen);
  const clocks = clocksAt(s, now);
  if (clocks[p.turn] > 0) return null;
  const winner = other(p.turn);
  const state = { ...s, left: clocks, at: now, offer: null };
  return canWinOnTime(p.board, winner) ? { state, result: chessResult(s, "time", winner) } : { state, result: chessResult(s, "time_material", null) };
}

function chessAct(s: ChessState, seat: number, action: Action, now: number): Step | { error: string } {
  const side = sideOfSeat(s, seat);
  if (!side) return refuse("You are not playing in this game.");
  const p = parseFen(s.fen);
  const stopped = (): ChessState => ({ ...s, left: clocksAt(s, now), at: now, offer: null });
  switch (action.type) {
    case "resign":
      return { state: stopped(), result: chessResult(s, "resigned", other(side)) };
    case "offer_draw":
      if (s.offer === seat) return refuse("You have already offered a draw.");
      if (s.offer !== null) return { state: stopped(), result: chessResult(s, "agreed", null) }; // both want it
      if (s.moves.length < 2) return refuse("You can offer a draw after the first moves.");
      if (s.offered[seat] !== undefined && s.moves.length - s.offered[seat] < 10) return refuse("You can offer a draw again after a few more moves.");
      return { state: { ...s, offer: seat, offered: { ...s.offered, [seat]: s.moves.length } } };
    case "answer_draw":
      if (s.offer === null || s.offer === seat) return refuse("There is no draw offer to answer.");
      return action.accept ? { state: stopped(), result: chessResult(s, "agreed", null) } : { state: { ...s, offer: null } };
    case "claim_draw": {
      if (p.turn !== side) return refuse("You can claim a draw on your own turn.");
      const claim = claimableDraw(p, s.seen);
      return claim ? { state: stopped(), result: chessResult(s, claim, null) } : refuse("A draw can't be claimed in this position.");
    }
    case "move": {
      if (p.turn !== side) return refuse("It isn't your turn.");
      const m = parseMove(action.move);
      if (!m || !legalMoves(p).some((l) => moveText(l) === moveText(m))) return refuse("That move isn't allowed.");
      const next = apply(p, m);
      const key = positionKey(next);
      const left = clocksAt(s, now);
      left[side] += CLOCKS[s.clock].inc * 1000;
      const state: ChessState = {
        ...s, fen: toFen(next), moves: [...s.moves, { san: san(p, m), uci: moveText(m) }], seen: { ...s.seen, [key]: (s.seen[key] ?? 0) + 1 },
        left, at: now, offer: s.offer === seat ? s.offer : null, // moving on declines the other player's offer
      };
      const end = ending(next, state.seen);
      if (!end) return { state };
      return { state: { ...state, offer: null }, result: chessResult(s, end, end === "checkmate" ? side : null) };
    }
    default:
      return refuse("That can't be done in chess.");
  }
}

// ---- Ludo ----

const short = (e: LudoEvent): string => {
  if (e.kind === "roll") return `${e.seat}r${e.die}`;
  if (e.kind === "move") return `${e.seat}m${e.token}>${e.to}${e.captured.map((c) => `x${c.seat}.${c.token}`).join("")}`;
  return `${e.seat}${e.kind}`;
};
const noted = (s: LudoState, event: LudoEvent, position: LudoPosition, now: number): LudoState => ({
  ...s, position, recent: [...s.recent, event].slice(-8), count: s.count + 1, log: [...s.log, short(event)], deadline: now + LUDO_TURN_SECONDS * 1000,
});

function ludoStep(state: LudoState, reason: Reason = "all_home"): Step {
  const p = state.position;
  if (!isOver(p)) return { state };
  const order = placings(p);
  const abandoned = reason === "left" && p.finished.length === 0 && (state.missed[order[0]] ?? 0) > 0;
  return {
    state,
    result: {
      reason: abandoned ? "abandoned" : reason,
      players: order.map((seat, i) => ({ seat, outcome: abandoned ? "draw" : i === 0 ? "win" : "loss", place: abandoned ? 1 : i + 1 })),
    },
  };
}

function ludoAct(s: LudoState, seat: number, action: Action, now: number, dice: () => number): Step | { error: string } {
  const p = s.position;
  if (!p.seats.includes(seat)) return refuse("You are not playing in this game.");
  if (action.type === "resign") {
    if (p.out.includes(seat)) return refuse("You have already left this game.");
    if (p.finished.includes(seat)) return refuse("You have already finished.");
    const next = leave(p, seat);
    const running = p.turn !== seat; // someone else's time keeps running
    const state = noted(s, { kind: "left", seat }, next, now);
    return ludoStep(running ? { ...state, deadline: s.deadline } : state, "left");
  }
  if (action.type !== "roll" && action.type !== "token") return refuse("That can't be done in Ludo.");
  if (p.turn !== seat) return refuse("It isn't your turn.");
  const done = action.type === "roll" ? (p.die === null ? roll(p, dice()) : null) : move(p, action.token);
  if (!done) return refuse(action.type === "roll" ? "Choose a token to move first." : "That token can't move.");
  return ludoStep({ ...noted(s, done.event, done.position, now), missed: { ...s.missed, [seat]: 0 } });
}

/** One missed turn: a number already rolled is played for them; otherwise the turn passes. */
function ludoMissed(s: LudoState, at: number): Step {
  const seat = s.position.turn;
  const missed = { ...s.missed, [seat]: (s.missed[seat] ?? 0) + 1 };
  if (missed[seat] >= LUDO_MISSES) return ludoStep({ ...noted(s, { kind: "left", seat }, leave(s.position, seat), at), missed }, "left");
  const token = autoToken(s.position);
  const played = token === null ? null : move(s.position, token);
  if (played) {
    // Never another go for someone who isn't there.
    const position = played.position.turn === seat ? passTurn(played.position) : played.position;
    return ludoStep({ ...noted(s, played.event, position, at), missed });
  }
  return ludoStep({ ...noted(s, { kind: "skip", seat }, passTurn(s.position), at), missed });
}

// ---- Both ----

/** What time alone has changed: a flag that fell, or turns that were missed. Null when nothing has. */
export function onTime(state: MatchState, now: number): Step | null {
  if (state.game === "chess") return chessTime(state, now);
  let step: Step | null = null;
  let s = state;
  while (now >= s.deadline) {
    step = ludoMissed(s, s.deadline);
    s = step.state as LudoState;
    if (step.result) break;
  }
  return step;
}

/** One player's action. Time is looked at first, so nobody can move after their time has run out. */
export function act(state: MatchState, seat: number, action: Action, now: number, dice: () => number): Step | { error: string } {
  const late = onTime(state, now);
  if (late) return late;
  return state.game === "chess" ? chessAct(state, seat, action, now) : ludoAct(state, seat, action, now, dice);
}

/** When to look at the clock again, so the screen can ask at the right moment. */
export function nextDeadline(state: MatchState): number {
  return state.game === "ludo" ? state.deadline : state.at + state.left[state.fen.split(" ")[1] as Side];
}

/** What the players' screens get: everything except the bookkeeping. */
export function forScreen(state: MatchState) {
  if (state.game === "ludo") {
    const { log: _log, ...rest } = state;
    void _log;
    return rest;
  }
  const { seen, offered: _offered, ...rest } = state;
  void _offered;
  return { ...rest, claim: claimableDraw(parseFen(state.fen), seen) };
}
export type ScreenState = ReturnType<typeof forScreen>;
