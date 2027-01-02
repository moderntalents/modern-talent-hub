// The server side of the Games Centre.
//
// Every function assumes the CALLER has been identified from their login: a person's id is never taken from the browser.
// Who may do what is decided in the database (0044); what a move does is decided by the referee (referee.ts). Dice come
// from the server's secure random numbers. It takes the service-role client as a parameter so the tests can run the same
// code against a real Postgres.

import { createHash, randomInt, randomUUID } from "node:crypto";
import type { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/messages/rules";
import { act, forScreen, nextDeadline, onTime, startMatch, type Action, type GameKind, type MatchState, type Step } from "@/lib/games/referee";
import { friendlyGameError, type AdminView, type HomeView, type MatchView, type RoomView } from "@/lib/games/rules";

export type Admin = ReturnType<typeof createAdminClient>;
export type Result<T extends object = object> = ({ ok: true } & T) | { ok: false; message: string };

/** Thrown when migration 0044 has not been run. */
export class GamesNotSetUp extends Error {}

export async function call<T>(admin: Admin, fn: string, args: Record<string, unknown>): Promise<T> {
  // These functions return JSON described in rules.ts rather than in the generated types.
  const client = admin as unknown as { rpc(fn: string, args: object): PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }> };
  const { data, error } = await client.rpc(fn, args);
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") throw new GamesNotSetUp("migration 0044 has not been run");
    throw new Error(error.message);
  }
  return data as T;
}

/** Runs a change; anything refused comes back as a message for the person. */
export async function attempt<T extends object>(step: string, run: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, ...(await run()) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!message.includes("games:")) console.error(`[games] ${step} failed:`, message);
    return { ok: false, message: friendlyGameError(message) };
  }
}

const say = (message: string) => new Error(`games:${message}`);
const dice = () => randomInt(1, 7);
/** What the history keeps of a match. */
const movesOf = (s: MatchState): string[] => (s.game === "chess" ? s.moves.map((m) => m.uci) : s.log);

interface Loaded {
  game: GameKind;
  status: RoomView["status"];
  round: number;
  version: number;
  options: { clock?: string };
  state: MatchState | null;
  seat: number;
  host: boolean;
  now: number;
  seats: { seat: number; rematch: boolean }[];
}

async function load(admin: Admin, user: string, room: string): Promise<Loaded> {
  const loaded = isUuid(room) ? await call<Loaded | null>(admin, "game_load", { p_user: user, p_room: room }) : null;
  if (!loaded) throw say("You are not in this room.");
  return loaded;
}

const save = (admin: Admin, room: string, version: number, step: Step) =>
  call<boolean>(admin, "game_save", {
    p_room: room, p_version: version, p_state: step.state, p_result: step.result ?? null, p_moves: step.result ? movesOf(step.state) : null,
  });

/** One action in a match. If another change got in first, it looks again and decides again. */
export async function playInRoom(admin: Admin, user: string, room: string, action: Action, count?: number, roller = dice): Promise<void> {
  for (let tries = 0; tries < 5; tries++) {
    const at = await load(admin, user, room);
    if (at.status !== "playing" || !at.state) throw say("This game isn't being played at the moment.");
    // A tap that was sent twice, or arrived late, must not be played on a later turn.
    const now = at.state.game === "chess" ? at.state.moves.length : at.state.count;
    if (count !== undefined && count !== now) return;
    const step = act(at.state, at.seat, action, at.now, roller);
    if ("error" in step) throw say(step.error);
    if (await save(admin, room, at.version, step)) return;
  }
  throw say("Please try again.");
}

/** A player's screen. Time that has run out meanwhile is settled first, so one player's phone is enough to end a game. */
export async function viewRoom(admin: Admin, user: string, room: string, session: string | null = null, after = 0): Promise<RoomView | null> {
  if (!isUuid(room)) return null;
  const read = () => call<(Omit<RoomView, "state"> & { state: MatchState | null }) | null>(admin, "game_view", { p_user: user, p_room: room, p_session: isUuid(session) ? session : null, p_after: after });
  let view = await read();
  if (view?.status === "playing" && view.state && view.now >= nextDeadline(view.state)) {
    const step = onTime(view.state, view.now);
    if (step) {
      await save(admin, room, view.version, step); // if someone else did it first, theirs is read below
      view = await read();
    }
  }
  return view && { ...view, state: view.state && forScreen(view.state) };
}

async function begin(admin: Admin, user: string, room: string, at: Loaded): Promise<boolean> {
  const state = startMatch(at.game, at.seats.map((s) => s.seat), at.options, at.now, at.round + 1);
  return call<boolean>(admin, "game_begin", { p_user: user, p_room: room, p_version: at.version, p_state: state });
}

export async function startRoom(admin: Admin, user: string, room: string): Promise<void> {
  const at = await load(admin, user, room);
  if (at.status === "closed") throw say("This room has been closed.");
  if (at.status !== "waiting") throw say("This game has already started.");
  if (!at.host) throw say("The player who opened the room starts the game.");
  if (at.seats.length < 2) throw say("You need at least one more player.");
  if (!(await begin(admin, user, room, at))) throw say("Someone just joined or left. Please look again, then start.");
}

/** "Play again". The next match starts by itself when everyone still in the room has said yes. */
export async function rematch(admin: Admin, user: string, room: string): Promise<void> {
  await call(admin, "game_want_rematch", { p_user: user, p_room: room });
  for (let tries = 0; tries < 3; tries++) {
    const at = await load(admin, user, room);
    if (at.status !== "finished" || at.seats.length < 2 || !at.seats.every((s) => s.rematch)) return;
    if (await begin(admin, user, room, at)) return;
  }
}

/** Leaving during a match counts as giving it up. */
export async function leaveRoom(admin: Admin, user: string, room: string): Promise<void> {
  const at = await load(admin, user, room).catch(() => null);
  if (at?.status === "playing") {
    await playInRoom(admin, user, room, { type: "resign" }).catch((err: Error) => {
      if (!err.message.includes("games:")) throw err; // already finished or out: nothing to give up
    });
  }
  if (isUuid(room)) await call(admin, "game_leave", { p_user: user, p_room: room });
}

// ---- Invitations. The link holds 122 random bits; the database keeps only a one-way hash of them.

export const hashInvite = (token: string) => createHash("sha256").update(`game-invite:${token.toLowerCase()}`).digest("hex");
export async function newInvite(admin: Admin, user: string, room: string): Promise<{ token: string; until: string }> {
  const token = randomUUID();
  const until = await call<string>(admin, "game_invite_new", { p_user: user, p_room: room, p_token_hash: hashInvite(token) });
  return { token, until };
}
export const joinByInvite = async (admin: Admin, user: string, token: string): Promise<string> => {
  if (!isUuid(token)) throw say("This invitation isn't valid.");
  return call<string>(admin, "game_join", { p_user: user, p_token_hash: hashInvite(token) });
};
/** For the page someone sees before signing in: the game and whether the link works, and nothing about anyone. */
export const peekInvite = async (admin: Admin, token: string): Promise<{ game: GameKind; open: boolean } | null> =>
  isUuid(token) ? call<{ game: GameKind; open: boolean } | null>(admin, "game_invite_peek", { p_token_hash: hashInvite(token) }) : null;

// ---- Reading

export const gamesHome = (admin: Admin, user: string) => call<HomeView | { refusal: string }>(admin, "game_home", { p_user: user });
export const viewMatch = async (admin: Admin, user: string, match: string) =>
  isUuid(match) ? call<MatchView | null>(admin, "game_match_view", { p_user: user, p_match: match }) : null;
export const avoidedPlayers = (admin: Admin, user: string) => call<{ id: string; name: string }[]>(admin, "game_avoided", { p_user: user });
export const gamesOverview = (admin: Admin, actor: string) => call<AdminView>(admin, "game_admin_overview", { p_actor: actor });
