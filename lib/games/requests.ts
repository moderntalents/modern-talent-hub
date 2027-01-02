// Everything a browser can ask the Games Centre to do, in one place: app/api/games/* only works out who is asking.
// Each request names what it wants; anything unknown or badly formed is refused before it reaches the database.

import { isUuid } from "@/lib/messages/rules";
import { isClock, type Action } from "@/lib/games/referee";
import { isGame, isReaction, isReportReason, type RoomView } from "@/lib/games/rules";
import { attempt, call, joinByInvite, leaveRoom, newInvite, playInRoom, rematch, startRoom, viewRoom, type Admin, type Result } from "@/lib/games/service";

export type Body = Record<string, unknown>;
const refuse = (message: string): never => {
  throw new Error(`games:${message}`);
};
const uuid = (x: unknown): string => (isUuid(x) ? (x as string) : refuse("That can't be done."));

async function limited(admin: Admin, key: string, max: number, seconds: number): Promise<void> {
  const { data, error } = await admin.rpc("hit_rate_limit", { p_key: key, p_max: max, p_window_seconds: seconds });
  if (error) throw new Error(error.message);
  if (data !== true) refuse("That is a lot in a short time. Please wait a little and try again.");
}

/** Requests from the Games Centre's own pages, outside a room. */
export function askGames(admin: Admin, me: string, body: Body): Promise<Result<{ room?: string | null }>> {
  return attempt(`request ${String(body.type).slice(0, 20)}`, async () => {
    switch (body.type) {
      case "create": {
        const game = isGame(body.game) ? body.game : refuse("Choose a game.");
        const max = game === "chess" ? 2 : Number(body.players);
        if (!Number.isInteger(max) || max < 2 || max > 4) refuse("Choose 2, 3 or 4 players.");
        if (game === "chess" && !isClock(body.clock)) refuse("Choose how long each player gets.");
        await limited(admin, `game-create:${me}`, 30, 3600);
        const room = await call<string>(admin, "game_create", { p_user: me, p_game: game, p_max: max, p_options: game === "chess" ? { clock: body.clock } : {} });
        if (body.opponent) {
          // The room exists either way; if the challenge is refused the room is closed again.
          try {
            await call(admin, "game_challenge", { p_user: me, p_room: room, p_opponent: uuid(body.opponent) });
          } catch (err) {
            await call(admin, "game_leave", { p_user: me, p_room: room });
            throw err;
          }
        }
        return { room };
      }
      case "join":
        await limited(admin, `game-join:${me}`, 60, 3600);
        return { room: await joinByInvite(admin, me, String(body.token ?? "")) };
      case "answer":
        return { room: await call<string | null>(admin, "game_answer", { p_user: me, p_invite: uuid(body.invite), p_accept: body.accept === true }) };
      case "unblock":
        await call(admin, "game_avoid_player", { p_user: me, p_other: uuid(body.player), p_on: false });
        return {};
      default:
        return refuse("That can't be done.");
    }
  });
}

type Extra = { view?: RoomView | null; token?: string; until?: string };

/** Requests from inside one room. Each answer brings the player's fresh screen with it. */
export function askRoom(admin: Admin, me: string, room: string, body: Body): Promise<Result<Extra>> {
  return attempt(`room ${String(body.type).slice(0, 20)}`, async () => {
    uuid(room);
    const session = isUuid(body.session) ? (body.session as string) : null;
    const extra: Extra = {};
    const play = (action: Action) => playInRoom(admin, me, room, action, typeof body.count === "number" ? body.count : undefined);
    switch (body.type) {
      case "move": await play({ type: "move", move: String(body.move) }); break;
      case "roll": await play({ type: "roll" }); break;
      case "token": await play({ type: "token", token: Number(body.token) }); break;
      case "resign": await playInRoom(admin, me, room, { type: "resign" }); break;
      case "offer_draw": await playInRoom(admin, me, room, { type: "offer_draw" }); break;
      case "answer_draw": await playInRoom(admin, me, room, { type: "answer_draw", accept: body.accept === true }); break;
      case "claim_draw": await playInRoom(admin, me, room, { type: "claim_draw" }); break;
      case "start": await startRoom(admin, me, room); break;
      case "rematch": await rematch(admin, me, room); break;
      case "leave": await leaveRoom(admin, me, room); return {};
      case "invite": Object.assign(extra, await newInvite(admin, me, room)); break;
      case "cancel_links": await call(admin, "game_invite_cancel", { p_user: me, p_room: room }); break;
      case "challenge": await call(admin, "game_challenge", { p_user: me, p_room: room, p_opponent: uuid(body.player) }); break;
      case "react":
        if (!isReaction(body.reaction)) refuse("That can't be sent.");
        await call(admin, "game_react", { p_user: me, p_room: room, p_reaction: body.reaction });
        break;
      case "report":
        if (!isReportReason(body.reason)) refuse("Choose what is wrong.");
        await limited(admin, `game-report:${me}`, 20, 86_400);
        await call(admin, "game_report", {
          p_user: me, p_room: room, p_reported: uuid(body.player), p_reason: body.reason, p_details: String(body.details ?? "").slice(0, 1000), p_avoid: body.block === true,
        });
        return {};
      case "call_join": await call(admin, "game_call_join", { p_user: me, p_room: room, p_session: uuid(session), p_camera: body.camera === true }); break;
      case "call_update":
        await call(admin, "game_call_update", { p_user: me, p_room: room, p_session: uuid(session), p_muted: body.muted === true, p_camera: body.camera === true });
        break;
      case "call_leave": await call(admin, "game_call_leave", { p_user: me, p_room: room, p_session: uuid(session) }); return {};
      case "signal":
        if (body.data === null || typeof body.data !== "object") refuse("That can't be sent.");
        await call(admin, "game_signal", { p_user: me, p_room: room, p_from: uuid(session), p_to: uuid(body.to), p_payload: body.data });
        return {};
      default: refuse("That can't be done.");
    }
    return { ...extra, view: await viewRoom(admin, me, room, session, Number(body.after) || 0) };
  });
}
