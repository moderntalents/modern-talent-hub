// Words, limits and types shared by the Games Centre's pages, its server side and the tests. Nothing here is secret.

import type { GameKind, MatchResult, Reason, ScreenState } from "@/lib/games/referee";

export const GAMES: Record<GameKind, { name: string; icon: string; line: string }> = {
  chess: { name: "Chess", icon: "♟️", line: "Two players, official rules and clocks" },
  ludo: { name: "Ludo", icon: "🎲", line: "Two to four players, fair dice" },
};
export const isGame = (x: unknown): x is GameKind => x === "chess" || x === "ludo";

/** The only things players can "say" to each other in writing. There is no free typing. */
export const REACTIONS = {
  hello: "👋 Hello!",
  good_luck: "🍀 Good luck!",
  good_move: "👏 Good move!",
  wow: "😮 Wow!",
  thinking: "🤔 Let me think",
  oops: "😅 Oops!",
  well_played: "🤝 Well played!",
  thanks: "🙏 Asante!",
} as const;
export type Reaction = keyof typeof REACTIONS;
export const isReaction = (x: unknown): x is Reaction => typeof x === "string" && Object.hasOwn(REACTIONS, x);

export const REPORT_REASONS = {
  safety: "I feel unsafe",
  bullying: "Bullying or unkind behaviour",
  inappropriate: "Something rude or inappropriate",
  contact: "Asked for my phone number, address or other contacts",
  cheating: "Cheating",
  other: "Something else",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;
export const isReportReason = (x: unknown): x is ReportReason => typeof x === "string" && Object.hasOwn(REPORT_REASONS, x);

export const REASON_WORDS: Record<Reason, string> = {
  checkmate: "by checkmate",
  stalemate: "stalemate: no legal move, but not in check",
  material: "not enough pieces left for checkmate",
  repetition5: "the same position happened five times",
  moves75: "75 moves each without a capture or a pawn move",
  repetition: "the same position happened three times",
  moves50: "50 moves each without a capture or a pawn move",
  resigned: "the other player resigned",
  time: "the time ran out",
  time_material: "time ran out, but the other player could not have given checkmate",
  agreed: "both players agreed",
  left: "the others left the game",
  all_home: "all tokens home first",
  abandoned: "everyone stopped playing",
};

/** "You won", "You lost" and so on, for one player. */
export function outcomeWords(game: GameKind, outcome: "win" | "loss" | "draw", place: number, players: number, reason: Reason): string {
  if (reason === "abandoned") return "Not finished";
  if (outcome === "draw") return "A draw";
  if (outcome === "win") return "You won! 🎉";
  return game === "ludo" && players > 2 ? `You came ${["", "first", "second", "third", "fourth"][place]}` : "You lost this time";
}

export const LUDO_COLOURS = [
  { name: "Red", main: "#d7263d", soft: "#f9d5da" },
  { name: "Green", main: "#1b8a4b", soft: "#cfeedd" },
  { name: "Yellow", main: "#e0a100", soft: "#fdf0c4" },
  { name: "Blue", main: "#1769c2", soft: "#d2e5fb" },
] as const;

/** What someone may do about calls: see game_call_right in the database. */
export type CallRight = "video" | "audio" | "off" | "stopped" | "ask" | "asked" | "declined";

export interface Player {
  id: string;
  seat: number;
  name: string;
  host: boolean;
  online: boolean;
  left: boolean;
  rematch: boolean;
  reaction: Reaction | null;
}
export interface CallMember {
  session: string;
  id: string;
  muted: boolean;
  camera: boolean;
}
export interface Signal {
  id: number;
  from: string;
  data: unknown;
}
export interface RoomView {
  id: string;
  game: GameKind;
  status: "waiting" | "playing" | "finished" | "closed";
  round: number;
  version: number;
  max_players: number;
  options: { clock?: string };
  state: ScreenState | null;
  result: MatchResult | null;
  /** The server's time in milliseconds, so that clocks agree on every device. */
  now: number;
  me: number;
  host: boolean;
  players: Player[];
  call: { right: CallRight; members: CallMember[]; signals: Signal[] };
}
export interface HomeView {
  refusal: null;
  call_right: CallRight;
  rooms: { id: string; game: GameKind; status: RoomView["status"]; with: string[] }[];
  challenges: { id: string; game: GameKind; from: string }[];
  opponents: { id: string; name: string }[];
  history: { id: string; game: GameKind; reason: Reason; outcome: "win" | "loss" | "draw"; place: number; players: number; ended_at: string; with: string[] }[];
  totals: Partial<Record<GameKind, { win: number; draw: number; loss: number }>>;
}
export interface MatchView {
  id: string;
  game: GameKind;
  reason: Reason;
  moves: string[];
  ended_at: string;
  me: number;
  players: { seat: number; name: string; outcome: "win" | "loss" | "draw"; place: number }[];
}
export interface AdminView {
  settings: { games_on: boolean; calls_on: boolean; minors_calls_on: boolean };
  reports: {
    id: string; game: GameKind; reason: ReportReason; details: string | null; in_call: boolean; at: string;
    reporter: string; reported: string; reported_id: string; minor: boolean; before: number;
  }[];
  restricted: { id: string; name: string; games: boolean; calls: boolean }[];
  rooms: { id: string; game: GameKind; status: string; adults: boolean; at: string; call: number; players: { id: string; name: string }[] }[];
  events: { at: string; action: string; by: string | null; about: string | null }[];
  played: number;
}

const FALLBACK = "Something went wrong. Please try again.";
/** A refusal meant for the person, or a general message: never the database's own words. */
export function friendlyGameError(message: string): string {
  const at = message.indexOf("games:");
  return at >= 0 ? message.slice(at + 6).split("\n")[0].trim() || FALLBACK : FALLBACK;
}
