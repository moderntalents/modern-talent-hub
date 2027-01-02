// The rules of Ludo. Pure functions with no imports: the server decides every turn and rolls the dice (it passes the number
// in), and the board in the browser and the tests use the same code.
//
// Each player has four tokens. A token's place is counted along its OWN path:
//   0        in the yard, waiting to start
//   1-51     on the track; 1 is the player's own start square
//   52-56    the player's own home column, where nobody else can go
//   57       home
//
// House rules (shown to players on the rules page):
//   * A 6 brings a token out. A 6, a capture and a token reaching home each give one more roll.
//   * Three 6s in a row: the third one is not played and the turn passes.
//   * Landing on another player's single token sends it back to its yard, except on the eight safe squares.
//   * Two tokens of one colour together are a block: others may pass it, but not land on it.
//   * A token must reach home with the exact number.

export const TOKENS = 4;
export const YARD = 0;
export const LAST_TRACK = 51;
export const HOME = 57;
const TRACK = 52;

/** Each seat starts a quarter of the track further on. Seats 0 and 2 sit opposite each other. */
export const startSquare = (seat: number) => seat * 13;
/** Square on the shared track (0-51), or null in the yard, the home column or home. */
export const trackSquare = (seat: number, place: number): number | null =>
  place >= 1 && place <= LAST_TRACK ? (startSquare(seat) + place - 1) % TRACK : null;
/** The four start squares, and the four starred squares eight further on. */
export const isSafe = (square: number) => square % 13 === 0 || square % 13 === 8;

export interface LudoPosition {
  /** Seats taking part, in playing order. */
  seats: number[];
  /** Places of each seat's four tokens. */
  tokens: Record<number, number[]>;
  turn: number;
  /** The number rolled and not yet played, or null when the next thing to do is roll. */
  die: number | null;
  /** 6s rolled in a row in this turn. */
  sixes: number;
  /** Seats that have brought every token home, in order. */
  finished: number[];
  /** Seats that left the game. */
  out: number[];
}

export const newLudo = (seats: number[], first = seats[0]): LudoPosition => ({
  seats: [...seats].sort((a, b) => a - b),
  tokens: Object.fromEntries(seats.map((s) => [s, Array<number>(TOKENS).fill(YARD)])),
  turn: first,
  die: null,
  sixes: 0,
  finished: [],
  out: [],
});

export const stillPlaying = (p: LudoPosition) => p.seats.filter((s) => !p.finished.includes(s) && !p.out.includes(s));
export const isOver = (p: LudoPosition) => stillPlaying(p).length <= 1;

const tokensOn = (p: LudoPosition, seat: number, square: number) =>
  (p.tokens[seat] ?? []).flatMap((place, i) => (trackSquare(seat, place) === square ? [i] : []));

/** Where a token would land, or null if it can't move this number. */
export function landing(p: LudoPosition, seat: number, token: number, die: number): number | null {
  const place = p.tokens[seat]?.[token];
  if (place === undefined || place === HOME) return null;
  if (place === YARD && die !== 6) return null;
  const to = place === YARD ? 1 : place + die;
  if (to > HOME) return null;
  const square = trackSquare(seat, to);
  if (square !== null && !isSafe(square) && p.seats.some((s) => s !== seat && tokensOn(p, s, square).length >= 2)) return null;
  return to;
}

/** Tokens the current player may move with the number they rolled. */
export const movable = (p: LudoPosition): number[] =>
  p.die === null ? [] : Array.from({ length: TOKENS }, (_, i) => i).filter((i) => landing(p, p.turn, i, p.die!) !== null);

/** The turn goes to the next player who is still playing. */
export function passTurn(p: LudoPosition): LudoPosition {
  const left = stillPlaying(p);
  const next = left.find((s) => s > p.turn) ?? left[0] ?? p.turn;
  return { ...p, turn: next, die: null, sixes: 0 };
}

export type LudoEvent =
  | { kind: "roll"; seat: number; die: number; result: "choose" | "no_move" | "three_sixes" }
  | { kind: "move"; seat: number; token: number; from: number; to: number; captured: { seat: number; token: number }[]; again: boolean }
  | { kind: "skip"; seat: number }
  | { kind: "left"; seat: number };

export function roll(p: LudoPosition, die: number): { position: LudoPosition; event: LudoEvent } | null {
  if (p.die !== null || isOver(p) || !Number.isInteger(die) || die < 1 || die > 6) return null;
  const seat = p.turn;
  const sixes = die === 6 ? p.sixes + 1 : 0;
  if (sixes === 3) return { position: passTurn(p), event: { kind: "roll", seat, die, result: "three_sixes" } };
  const rolled = { ...p, die, sixes };
  if (movable(rolled).length > 0) return { position: rolled, event: { kind: "roll", seat, die, result: "choose" } };
  // A 6 that can't be played still earns the next roll.
  return { position: die === 6 ? { ...rolled, die: null } : passTurn(p), event: { kind: "roll", seat, die, result: "no_move" } };
}

export function move(p: LudoPosition, token: number): { position: LudoPosition; event: LudoEvent } | null {
  if (p.die === null || !Number.isInteger(token) || !movable(p).includes(token)) return null;
  const seat = p.turn;
  const from = p.tokens[seat][token];
  const to = landing(p, seat, token, p.die)!;
  const tokens = { ...p.tokens, [seat]: p.tokens[seat].map((place, i) => (i === token ? to : place)) };
  const captured: { seat: number; token: number }[] = [];
  const square = trackSquare(seat, to);
  if (square !== null && !isSafe(square)) {
    for (const s of p.seats) {
      if (s === seat) continue;
      for (const t of tokensOn(p, s, square)) {
        captured.push({ seat: s, token: t });
        tokens[s] = tokens[s].map((place, i) => (i === t ? YARD : place));
      }
    }
  }
  const done = tokens[seat].every((place) => place === HOME);
  const again = !done && (p.die === 6 || captured.length > 0 || to === HOME);
  let position: LudoPosition = { ...p, tokens, die: null, finished: done ? [...p.finished, seat] : p.finished };
  // The count of 6s carries on only through 6s, so a bonus roll for a capture starts again from none.
  if (again) position = { ...position, sixes: p.die === 6 ? p.sixes : 0 };
  else position = passTurn(position);
  return { position, event: { kind: "move", seat, token, from, to, captured, again } };
}

/** Takes a seat out of the game. Its tokens leave the board, so they block nobody. */
export function leave(p: LudoPosition, seat: number): LudoPosition {
  if (!stillPlaying(p).includes(seat)) return p;
  const next = { ...p, out: [...p.out, seat], tokens: { ...p.tokens, [seat]: Array<number>(TOKENS).fill(YARD) } };
  return p.turn === seat ? passTurn(next) : next;
}

/** Final order: those who got home first, then the one still on the board, then those who left (the last to leave first). */
export const placings = (p: LudoPosition): number[] => [...p.finished, ...stillPlaying(p), ...[...p.out].reverse()];

/** A sensible token for a player whose time ran out after rolling: get home, capture, leave the yard, or the furthest along. */
export function autoToken(p: LudoPosition): number | null {
  const options = movable(p);
  if (options.length === 0) return null;
  const score = (i: number) => {
    const r = move(p, i)!.event as Extract<LudoEvent, { kind: "move" }>;
    return (r.to === HOME ? 1000 : 0) + r.captured.length * 500 + (r.from === YARD ? 200 : 0) + r.to;
  };
  return options.reduce((best, i) => (score(i) > score(best) ? i : best));
}
