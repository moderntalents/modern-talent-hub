"use client";

import { HOME, TOKENS, YARD, isSafe, startSquare, trackSquare } from "@/lib/games/ludo";
import { LUDO_COLOURS } from "@/lib/games/rules";

// The board is a grid of 15 by 15 squares. The shared track runs clockwise from seat 0's start.
const range = (n: number, from: number, by: number) => Array.from({ length: n }, (_, i) => from + i * by);
export const TRACK_CELLS: [number, number][] = [
  ...range(5, 1, 1).map((x): [number, number] => [x, 6]), ...range(6, 5, -1).map((y): [number, number] => [6, y]), [7, 0],
  ...range(6, 0, 1).map((y): [number, number] => [8, y]), ...range(6, 9, 1).map((x): [number, number] => [x, 6]), [14, 7],
  ...range(6, 14, -1).map((x): [number, number] => [x, 8]), ...range(6, 9, 1).map((y): [number, number] => [8, y]), [7, 14],
  ...range(6, 14, -1).map((y): [number, number] => [6, y]), ...range(6, 5, -1).map((x): [number, number] => [x, 8]), [0, 7], [0, 6],
];
const HOME_COLUMN: [number, number][][] = [
  range(5, 1, 1).map((x) => [x, 7]), range(5, 1, 1).map((y) => [7, y]), range(5, 13, -1).map((x) => [x, 7]), range(5, 13, -1).map((y) => [7, y]),
];
const YARD_AT: [number, number][] = [[0, 0], [9, 0], [9, 9], [0, 9]];
const HOME_AT: [number, number][] = [[6.2, 7], [7, 6.2], [7.8, 7], [7, 7.8]];

/** The middle of a token's square. */
function placeOf(seat: number, token: number, place: number): [number, number] {
  if (place === YARD) return [YARD_AT[seat][0] + (token % 2 ? 4 : 2), YARD_AT[seat][1] + (token > 1 ? 4 : 2)];
  const square = trackSquare(seat, place);
  const [x, y] = square !== null ? TRACK_CELLS[square] : place === HOME ? HOME_AT[seat] : HOME_COLUMN[seat][place - 52];
  return [x + 0.5, y + 0.5];
}

const STAR = "M0-.36.1-.11.36-.1.16.07.23.32 0 .17-.23.32-.16.07-.36-.1-.1-.11z";

export function LudoBoard({ seats, tokens, movable, names, onToken }: { seats: number[]; tokens: Record<number, number[]>; movable: number[]; names: Record<number, string>; onToken: (token: number) => void; }) {
  // Tokens that share a square are drawn smaller, side by side.
  const all = seats.flatMap((seat) => Array.from({ length: TOKENS }, (_, token) => ({ seat, token, place: tokens[seat][token], at: placeOf(seat, token, tokens[seat][token]) })));
  const groups = new Map<string, number>();
  const sizes = new Map<string, number>();
  for (const t of all) sizes.set(t.at.join(), (sizes.get(t.at.join()) ?? 0) + 1);
  const turnSeat = movable.length ? movable[0] >> 2 : null;
  return (
    <svg viewBox="0 0 15 15" className="mx-auto block w-full max-w-[min(100%,34rem,calc(100dvh-13rem))] min-w-[min(100%,17rem)] select-none rounded-2xl border-2 border-line bg-white" role="group" aria-label="Ludo board">
      {YARD_AT.map(([x, y], seat) => {
        const c = LUDO_COLOURS[seat];
        const playing = seats.includes(seat);
        return (
          <g key={seat} opacity={playing ? 1 : 0.35}>
            <rect x={x} y={y} width="6" height="6" fill={c.main} />
            <rect x={x + 0.9} y={y + 0.9} width="4.2" height="4.2" rx="0.6" fill="#fff" />
            {[0, 1, 2, 3].map((t) => <circle key={t} cx={x + (t % 2 ? 4 : 2)} cy={y + (t > 1 ? 4 : 2)} r="0.62" fill={c.soft} stroke={c.main} strokeWidth="0.05" />)}
            {names[seat] && <text x={x + 3} y={y + 0.64} fontSize="0.56" fontWeight="700" textAnchor="middle" fill="#fff">{names[seat]}</text>}
          </g>
        );
      })}
      {TRACK_CELLS.map(([x, y], i) => {
        const start = LUDO_COLOURS.findIndex((_, seat) => startSquare(seat) === i);
        return (
          <g key={i}>
            <rect x={x} y={y} width="1" height="1" fill={start >= 0 ? LUDO_COLOURS[start].soft : "#fff"} stroke="#9fb0bd" strokeWidth="0.04" />
            {isSafe(i) && <path d={STAR} transform={`translate(${x + 0.5} ${y + 0.5})`} fill={start >= 0 ? LUDO_COLOURS[start].main : "#9fb0bd"} opacity="0.75" />}
          </g>
        );
      })}
      {HOME_COLUMN.map((cells, seat) => cells.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={LUDO_COLOURS[seat].main} stroke="#fff" strokeWidth="0.04" />))}
      {["6,6 6,9 7.5,7.5", "6,6 9,6 7.5,7.5", "9,6 9,9 7.5,7.5", "9,9 6,9 7.5,7.5"].map((points, seat) => <polygon key={seat} points={points} fill={LUDO_COLOURS[seat].main} stroke="#fff" strokeWidth="0.05" />)}
      {all.map(({ seat, token, place, at }) => {
        const key = at.join();
        const n = groups.get(key) ?? 0;
        groups.set(key, n + 1);
        const many = sizes.get(key)!;
        const r = many > 1 ? 0.27 : 0.38;
        const [dx, dy] = many > 1 ? [[-0.22, -0.22], [0.22, 0.22], [0.22, -0.22], [-0.22, 0.22]][n % 4] : [0, 0];
        const can = turnSeat === seat && movable.includes(seat * 4 + token);
        const where = place === YARD ? "in the yard" : place === HOME ? "home" : `${HOME - place} steps from home`;
        const pick = can ? () => onToken(token) : undefined;
        return (
          <g key={`${seat}-${token}`} style={{ transform: `translate(${at[0] + dx}px, ${at[1] + dy}px)`, transition: "transform 350ms ease" }} className={`motion-reduce:!transition-none ${can ? "cursor-pointer outline-none" : ""}`}
            role={can ? "button" : "img"} tabIndex={can ? 0 : undefined} aria-label={`${LUDO_COLOURS[seat].name} token ${token + 1}, ${where}${can ? ". Move this one" : ""}`}
            onClick={pick} onKeyDown={pick && ((e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } })}>
            {can && <circle r="0.72" fill="transparent" />}
            {can && <circle r={r + 0.13} fill="none" stroke="#0f1a24" strokeWidth="0.09" strokeDasharray="0.25 0.14" className="animate-pulse motion-reduce:animate-none" />}
            <circle r={r} fill={LUDO_COLOURS[seat].main} stroke="#fff" strokeWidth="0.09" />
            <circle r={r * 0.55} fill="#fff" opacity="0.92" />
            <text y={r * 0.33} fontSize={r * 0.95} fontWeight="700" textAnchor="middle" fill={LUDO_COLOURS[seat].main}>{token + 1}</text>
          </g>
        );
      })}
    </svg>
  );
}

const PIPS: Record<number, [number, number][]> = {
  1: [[2, 2]], 2: [[1, 1], [3, 3]], 3: [[1, 1], [2, 2], [3, 3]], 4: [[1, 1], [3, 1], [1, 3], [3, 3]],
  5: [[1, 1], [3, 1], [2, 2], [1, 3], [3, 3]], 6: [[1, 1], [3, 1], [1, 2], [3, 2], [1, 3], [3, 3]],
};
export function Die({ value, colour, rolling }: { value: number | null; colour: string; rolling?: boolean }) {
  return (
    <svg viewBox="0 0 4 4" className={`h-14 w-14 shrink-0 ${rolling ? "animate-spin motion-reduce:animate-none" : ""}`} role="img" aria-label={value ? `The dice shows ${value}` : "Dice"}>
      <rect x="0.15" y="0.15" width="3.7" height="3.7" rx="0.7" fill="#fff" stroke={colour} strokeWidth="0.25" />
      {(value ? PIPS[value] : []).map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="0.38" fill={colour} />)}
    </svg>
  );
}
