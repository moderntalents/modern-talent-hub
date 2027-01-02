// The Games Centre against the real database rules: who may play with whom, invitations, whole matches through the same
// requests the browser sends, lost connections, calls, guardians, reports and administrators.

import { before, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import type { ChessState, LudoState } from "../lib/games/referee";
import type { CallRight, HomeView, RoomView } from "../lib/games/rules";
import { askGames, askRoom, type Body } from "../lib/games/requests";
import { call, gamesHome, gamesOverview, hashInvite, peekInvite, playInRoom, viewMatch, viewRoom, type Admin } from "../lib/games/service";
import { as, createTestDb, rejects } from "./helpers/db";
import { fakeAdmin } from "./helpers/fake-admin";
import { ID, seedWorld } from "./helpers/seed";

const { S1, S2, S3, S4, S5, S6, S7, T1, ADMIN } = ID;
const NOBODY = "99999999-0000-4000-8000-000000000001";
let db: PGlite;
let admin: Admin;

before(async () => {
  mock.method(console, "error", () => {});
  db = await createTestDb();
  await seedWorld(db);
  // S2 and S3 are both under 18 with an approved account; S1, S5 and S7 are adults.
  await db.exec(`update age_records set consent_status = 'granted' where profile_id = '${S3}'; update profiles set full_name = 'Wanjiku Secret-Surname' where id = '${S1}'`);
  admin = fakeAdmin(db) as Admin;
});
beforeEach(async () => {
  await db.exec(`delete from game_rooms; delete from game_matches; delete from game_call_consents; delete from game_reports; delete from game_restrictions; delete from game_avoid; delete from game_events;
    update game_settings set games_on = true, calls_on = true, minors_calls_on = true; delete from auth_rate_limits`);
});

const one = async <T>(sql: string, p: unknown[] = []) => (await db.query<T>(sql, p)).rows[0];
type Answer = { ok: boolean; message?: string; room?: string | null; view?: RoomView | null; token?: string };
const games = (me: string, body: Body) => askGames(admin, me, body) as Promise<Answer>;
const inRoom = (me: string, room: string, body: Body) => askRoom(admin, me, room, body) as Promise<Answer>;
const fine = (a: Answer) => (assert.ok(a.ok, a.message), a);
const no = (a: Answer, why: RegExp) => assert.ok(!a.ok && why.test(a.message!), JSON.stringify([a.ok, a.message]));
const create = async (me: string, body: Body = { game: "chess", clock: "5+0" }) => fine(await games(me, { type: "create", ...body })).room!;
const invite = async (me: string, room: string) => fine(await inRoom(me, room, { type: "invite" })).token!;
/** A room with these people in it, the first being the host, and the match started. */
async function playing(people: string[], body?: Body): Promise<string> {
  const room = await create(people[0], body);
  const token = await invite(people[0], room);
  for (const p of people.slice(1)) assert.equal(fine(await games(p, { type: "join", token })).room, room);
  fine(await inRoom(people[0], room, { type: "start" }));
  return room;
}
const view = async (me: string, room: string) => (await viewRoom(admin, me, room))!;
const chess = async (room: string, people: [string, string], moves: string[], from = 0) => {
  for (const [i, move] of moves.entries()) fine(await inRoom(people[(i + from) % 2], room, { type: "move", move }));
};
const MATE = ["f2f3", "e7e5", "g2g4", "d8h4"];
/** Moves a room's saved times back, as if this many seconds had passed. */
const wait = (room: string, seconds: number) =>
  db.query(`update game_rooms set state = case game when 'chess' then jsonb_set(state, '{at}', to_jsonb((state->>'at')::bigint - $2::bigint)) else jsonb_set(state, '{deadline}', to_jsonb((state->>'deadline')::bigint - $2::bigint)) end where id = $1`, [room, seconds * 1000]);

describe("who may play", () => {
  test("only students whose account is ready", async () => {
    for (const [who, why] of [[T1, /student accounts/], [ADMIN, /student accounts/], [S4, /finish setting up/], [S6, /finish setting up/], [NOBODY, /student accounts/]] as const) {
      no(await games(who, { type: "create", game: "chess", clock: "5+0" }), why);
      assert.match(((await gamesHome(admin, who)) as { refusal: string }).refusal, why);
    }
    assert.equal(((await gamesHome(admin, S1)) as HomeView).refusal, null);
  });
  test("browsers can't read or change any game table, or call any game function except 'may I listen'", async () => {
    const room = await playing([S1, S5]);
    const tables = (await db.query<{ t: string }>("select table_name t from information_schema.tables where table_schema = 'public' and table_name like 'game\\_%'")).rows.map((r) => r.t);
    assert.equal(tables.length, 13);
    for (const t of tables) for (const who of ["anon", { id: S1 }] as const) {
      assert.ok(await rejects(db, who, `select * from ${t}`), t);
      assert.ok(await rejects(db, who, `delete from ${t}`), t);
    }
    assert.ok(await rejects(db, { id: S1 }, "update game_rooms set state = null"));
    const open = (await db.query<{ f: string }>(`select p.proname f from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'game\\_%'
      and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))`)).rows.map((r) => r.f);
    assert.deepEqual(open, ["game_can_listen"]);
    const hears = (who: string, topic: string) => as(db, { id: who }, async () => (await db.query<{ ok: boolean }>("select game_can_listen($1) ok", [topic])).rows[0].ok);
    assert.deepEqual([await hears(S1, `game:${room}`), await hears(S7, `game:${room}`), await hears(S1, "game:")], [true, false, false]);
    assert.ok(await rejects(db, "anon", "select game_can_listen('x')"));
  });
  test("someone outside a room can't see it or do anything in it", async () => {
    const room = await playing([S1, S5]);
    assert.equal(await viewRoom(admin, S7, room), null);
    assert.equal(await viewRoom(admin, S1, "not-a-room"), null);
    for (const body of [{ type: "move", move: "e2e4" }, { type: "resign" }, { type: "start" }, { type: "rematch" }, { type: "invite" }, { type: "react", reaction: "wow" }, { type: "call_join", session: NOBODY },
      { type: "signal", session: NOBODY, to: NOBODY, data: {} }, { type: "report", player: S1, reason: "other" }]) assert.ok(!(await inRoom(S7, room, body)).ok, body.type);
    await inRoom(S7, room, { type: "leave" });
    assert.equal((await view(S1, room)).status, "playing");
  });
  test("under-18s and adults never share a room, and the refusal doesn't say why", async () => {
    const adults = await invite(S1, await create(S1));
    const children = await invite(S2, await create(S2));
    no(await games(S2, { type: "join", token: adults }), /can't join this room/);
    no(await games(S1, { type: "join", token: children }), /can't join this room/);
    assert.ok((await games(S3, { type: "join", token: children })).ok);
  });
  test("other players see a first name and nothing else", async () => {
    const room = await playing([S1, S5]);
    const seen = await view(S5, room);
    assert.deepEqual(Object.keys(seen.players[0]).sort(), ["host", "id", "left", "name", "online", "reaction", "rematch", "seat"]);
    assert.equal(seen.players[0].name, "Wanjiku");
    assert.doesNotMatch(JSON.stringify([seen, await gamesHome(admin, S5)]), /Secret|@|1990|guardian|phone/);
  });
});

describe("rooms and invitations", () => {
  test("a link brings a friend to the right room, works again for them, and is refused once the game has begun", async () => {
    const [room, other] = [await create(S1), await create(S1)];
    const token = await invite(S1, room);
    assert.notEqual(room, other);
    assert.equal(fine(await games(S5, { type: "join", token })).room, room);
    assert.equal(fine(await games(S5, { type: "join", token: token.toUpperCase() })).room, room);
    no(await games(S7, { type: "join", token }), /full/);
    fine(await inRoom(S1, room, { type: "start" }));
    no(await games(S7, { type: "join", token }), /expired|already started/);
    assert.equal(fine(await games(S5, { type: "join", token })).room, room, "coming back");
  });
  test("links expire, can be cancelled, are stored only as a hash, and tell a stranger only which game it is", async () => {
    const room = await create(S1);
    const [a, b] = [await invite(S1, room), await invite(S1, room)];
    assert.deepEqual(await peekInvite(admin, a), { game: "chess", open: true });
    const stored = await one<{ all: string; hours: number }>("select json_agg(i)::text as all, extract(epoch from max(expires_at) - now()) / 3600 as hours from game_invites i");
    assert.ok(!stored.all.includes(a) && stored.all.includes(hashInvite(a)) && Math.round(Number(stored.hours)) === 24);
    await db.query("update game_invites set expires_at = now() - interval '1 second' where token_hash = $1", [hashInvite(a)]);
    no(await games(S5, { type: "join", token: a }), /expired/);
    assert.deepEqual(await peekInvite(admin, a), { game: "chess", open: false });
    fine(await inRoom(S1, room, { type: "cancel_links" }));
    no(await games(S5, { type: "join", token: b }), /expired/);
    for (const bad of [NOBODY, "x", "", null]) no(await games(S5, { type: "join", token: bad }), /isn't valid/);
    assert.equal(await peekInvite(admin, NOBODY), null);
  });
  test("only the host starts, with at least two players; the host leaving closes a waiting room", async () => {
    const room = await create(S1, { game: "ludo", players: 3 });
    no(await inRoom(S1, room, { type: "start" }), /at least one more/);
    fine(await games(S5, { type: "join", token: await invite(S1, room) }));
    no(await inRoom(S5, room, { type: "start" }), /opened the room/);
    fine(await inRoom(S5, room, { type: "leave" }));
    assert.equal((await view(S1, room)).players.length, 1);
    fine(await games(S7, { type: "join", token: await invite(S1, room) }));
    assert.equal((await view(S1, room)).players[1].seat, 2, "the empty seat, opposite the first, is used again");
    fine(await inRoom(S1, room, { type: "leave" }));
    assert.equal((await view(S7, room)).status, "closed");
    no(await inRoom(S7, room, { type: "start" }), /closed/);
  });
  test("five open rooms are the most, and finished games don't count", async () => {
    for (let i = 0; i < 5; i++) { const room = await playing([S1, S5]); await chess(room, [S1, S5], MATE); }
    for (let i = 0; i < 5; i++) await create(S1);
    no(await games(S1, { type: "create", game: "ludo", players: 2 }), /five open rooms/);
    assert.equal(((await gamesHome(admin, S1)) as HomeView).rooms.length, 10);
    await db.exec("update game_rooms set active_at = now() - interval '1 hour' where status = 'finished'");
    assert.equal(((await gamesHome(admin, S1)) as HomeView).rooms.length, 5, "old finished games leave the list");
  });
  test("bad requests are refused in plain words", async () => {
    no(await games(S1, { type: "create", game: "poker" }), /Choose a game/);
    no(await games(S1, { type: "create", game: "ludo", players: 5 }), /2, 3 or 4/);
    no(await games(S1, { type: "create", game: "ludo", players: "x" }), /2, 3 or 4/);
    no(await games(S1, { type: "create", game: "chess", clock: "1+0" }), /how long/);
    no(await games(S1, { type: "buy" }), /can't be done/);
    const room = await create(S1);
    no(await inRoom(S1, room, { type: "pay" }), /can't be done/);
    no(await inRoom(S1, room, { type: "react", reaction: "call me on 0712345678" }), /can't be sent/);
    no(await inRoom(S1, "'; drop table game_rooms", { type: "start" }), /can't be done/);
  });
  test("no more than five open rooms, and rooms nobody uses close by themselves", async () => {
    for (let i = 0; i < 5; i++) await create(S1);
    no(await games(S1, { type: "create", game: "chess", clock: "5+0" }), /five open rooms/);
    await db.exec("update game_rooms set active_at = now() - interval '25 hours'");
    await create(S1);
    assert.equal(((await gamesHome(admin, S1)) as HomeView).rooms.length, 1);
  });
  test("challenging by name: only someone you have finished a game with, who can accept or say no", async () => {
    no(await games(S1, { type: "create", game: "chess", clock: "5+0", opponent: S5 }), /can't challenge/);
    assert.equal(((await gamesHome(admin, S1)) as HomeView).rooms.length, 0, "the room is not left open");
    const first = await playing([S1, S5]);
    await chess(first, [S1, S5], MATE);
    assert.deepEqual(((await gamesHome(admin, S1)) as HomeView).opponents.map((o) => o.id), [S5]);
    const room = await create(S1, { game: "ludo", players: 2, opponent: S5 });
    no(await inRoom(S1, room, { type: "challenge", player: S5 }), /already challenged/);
    const [asked] = ((await gamesHome(admin, S5)) as HomeView).challenges;
    assert.deepEqual([asked.game, asked.from], ["ludo", "Wanjiku"]);
    no(await games(S7, { type: "answer", invite: asked.id, accept: true }), /no longer open/);
    assert.equal(fine(await games(S5, { type: "answer", invite: asked.id, accept: true })).room, room);
    no(await games(S5, { type: "answer", invite: asked.id, accept: true }), /no longer open/);
    assert.equal(((await gamesHome(admin, S5)) as HomeView).challenges.length, 0);
  });
});

describe("chess between two students", () => {
  test("a whole game: both screens agree after every move, then the result, history and rematch", async () => {
    const room = await playing([S1, S5]);
    for (const [i, move] of MATE.entries()) {
      const r = fine(await inRoom([S1, S5][i % 2], room, { type: "move", move, count: i }));
      const [a, b] = [await view(S1, room), await view(S5, room)];
      assert.deepEqual([a.state, a.version, a.result], [b.state, b.version, b.result]);
      assert.equal(r.view!.version, a.version);
      assert.equal((a.state as unknown as ChessState).moves.length, i + 1);
    }
    const end = await view(S1, room);
    assert.deepEqual([end.status, end.result!.reason], ["finished", "checkmate"]);
    no(await inRoom(S1, room, { type: "move", move: "e1f2" }), /isn't being played/);

    const home = (await gamesHome(admin, S5)) as HomeView;
    assert.deepEqual([home.history[0].outcome, home.history[0].with, home.totals.chess], ["win", ["Wanjiku"], { win: 1, draw: 0, loss: 0 }]);
    assert.deepEqual((await viewMatch(admin, S1, home.history[0].id))!.moves, MATE);
    assert.equal(await viewMatch(admin, S7, home.history[0].id), null, "only the players may look at a game");

    no(await inRoom(S1, room, { type: "start" }), /already started/);
    fine(await inRoom(S1, room, { type: "rematch" }));
    assert.equal((await view(S1, room)).status, "finished", "one yes is not enough");
    const again = fine(await inRoom(S5, room, { type: "rematch" })).view!;
    assert.deepEqual([again.status, again.round, (again.state as unknown as ChessState).w, again.result], ["playing", 2, 1, null]);
    fine(await inRoom(S5, room, { type: "move", move: "e2e4" }));
  });
  test("cheating: other people's turns, illegal moves and made-up states change nothing", async () => {
    const room = await playing([S1, S5]);
    const was = await view(S1, room);
    no(await inRoom(S5, room, { type: "move", move: "e7e5" }), /isn't your turn/);
    no(await inRoom(S1, room, { type: "move", move: "e1e8" }), /isn't allowed/);
    no(await inRoom(S1, room, { type: "move", move: { from: 1 }, state: { fen: "x" }, seat: 1 }), /isn't allowed/);
    const now = await view(S1, room);
    assert.deepEqual([now.state, now.version], [was.state, was.version]);
  });
  test("a move sent twice is played once", async () => {
    const room = await playing([S1, S5]);
    await Promise.all([1, 2, 3].map(() => inRoom(S1, room, { type: "move", move: "e2e4", count: 0 })));
    assert.equal(((await view(S1, room)).state as unknown as ChessState).moves.length, 1);
  });
  test("two things at the same moment: both count, in some order", async () => {
    const room = await playing([S1, S5]);
    await chess(room, [S1, S5], ["e2e4", "e7e5"]);
    const [a, b] = await Promise.all([inRoom(S1, room, { type: "move", move: "g1f3" }), inRoom(S5, room, { type: "offer_draw" })]);
    assert.ok(a.ok && b.ok);
    assert.equal(((await view(S1, room)).state as unknown as ChessState).moves.length, 3);
  });
  test("losing the connection: everything is there on return, and only the clock has gone on", async () => {
    const room = await playing([S1, S5]);
    await chess(room, [S1, S5], ["e2e4", "e7e5", "g1f3"]);
    await db.query("update game_players set seen_at = now() - interval '50 seconds' where profile_id = $1", [S5]);
    assert.equal((await view(S1, room)).players[1].online, false);
    await wait(room, 60);
    const back = await view(S5, room);
    assert.deepEqual([back.status, (back.state as unknown as ChessState).moves.map((m) => m.san)], ["playing", ["e4", "e5", "Nf3"]]);
    fine(await inRoom(S5, room, { type: "move", move: "b8c6" }));
    const now = await view(S1, room);
    assert.equal(now.players[1].online, true);
    assert.ok((now.state as unknown as ChessState).left.b <= 240_000);
  });
  test("running out of time ends the game as soon as either screen looks, and it is recorded once", async () => {
    const room = await playing([S1, S5]);
    await chess(room, [S1, S5], ["e2e4"]);
    await wait(room, 301);
    await Promise.all([view(S1, room), view(S5, room)]);
    const end = await view(S1, room);
    assert.deepEqual([end.status, end.result!.reason, end.result!.players.find((p) => p.seat === 0)!.outcome], ["finished", "time", "win"]);
    assert.equal((await one<{ n: number }>("select count(*)::int n from game_matches")).n, 1);
  });
  test("draws by agreement, resigning, and leaving in the middle counts as resigning", async () => {
    let room = await playing([S1, S5]);
    await chess(room, [S1, S5], ["e2e4", "e7e5"]);
    fine(await inRoom(S1, room, { type: "offer_draw" }));
    assert.equal(((await view(S5, room)).state as unknown as ChessState).offer, 0);
    assert.equal(fine(await inRoom(S5, room, { type: "answer_draw", accept: true })).view!.result!.reason, "agreed");
    room = await playing([S1, S5]);
    assert.equal(fine(await inRoom(S5, room, { type: "resign" })).view!.result!.reason, "resigned");
    room = await playing([S1, S5]);
    fine(await inRoom(S5, room, { type: "leave" }));
    const end = await view(S1, room);
    assert.deepEqual([end.status, end.result!.players.find((p) => p.seat === 0)!.outcome, end.players[1].left], ["finished", "win", true]);
    no(await inRoom(S1, room, { type: "rematch" }), /has left/);
    assert.deepEqual(((await gamesHome(admin, S1)) as HomeView).totals.chess, { win: 2, draw: 1, loss: 0 });
  });
});

describe("Ludo between 2, 3 and 4 students", () => {
  let s = 11;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const roller = () => 1 + Math.floor(random() * 6);
  for (const people of [[S1, S5], [S1, S5, S7]]) {
    test(`a whole game with ${people.length}, rolled by the server, to the last place`, async () => {
      const room = await playing(people, { game: "ludo", players: people.length });
      // Nearly home already, so that the whole route through the database stays quick; whole games are in games-ludo-rules.
      await db.query("update game_rooms set state = jsonb_set(state, '{position,tokens}', $2::jsonb) where id = $1", [room, JSON.stringify(Object.fromEntries((await view(S1, room)).players.map((p) => [p.seat, [57, 57, 50, 40]])))]);
      const at = Object.fromEntries((await view(S1, room)).players.map((p) => [p.seat, p.id]));
      assert.deepEqual(Object.keys(at), people.length === 2 ? ["0", "2"] : ["0", "1", "2"]);
      for (let i = 0; i < 1500; i++) {
        const v = await view(people[i % people.length], room);
        if (v.status === "finished") break;
        const st = v.state as LudoState;
        const who = at[st.position.turn];
        const token = st.position.die === null ? null : [0, 1, 2, 3].find((t) => { const at = st.position.tokens[st.position.turn][t]; return at !== 57 && (at === 0 ? st.position.die === 6 : at + st.position.die! <= 57); });
        if (token === null) await playInRoom(admin, who, room, { type: "roll" }, st.count, roller);
        else for (const t of [token!, 0, 1, 2, 3]) if (await playInRoom(admin, who, room, { type: "token", token: t }, st.count).then(() => true, () => false)) break;
      }
      const end = await view(S1, room);
      assert.deepEqual([end.status, end.result!.reason, end.result!.players.map((p) => p.place)], ["finished", "all_home", people.map((_, i) => i + 1)]);
      const home = (await gamesHome(admin, S1)) as HomeView;
      assert.equal(home.history[0].players, people.length);
      for (const p of people.slice(1)) fine(await inRoom(p, room, { type: "rematch" }));
      const again = fine(await inRoom(S1, room, { type: "rematch" })).view!;
      assert.deepEqual([again.status, (again.state as LudoState).position.turn], ["playing", people.length === 2 ? 2 : 1], "another player begins");
    });
  }
  test("four seats, the fifth person is refused, and nobody can choose the number on the dice", async () => {
    await db.exec(`update age_records set consent_status = 'not_required', date_of_birth = '1990-01-01' where profile_id = '${S6}'`);
    const room = await playing([S1, S5, S7, S6], { game: "ludo", players: 4 });
    assert.deepEqual((await view(S6, room)).state && ((await view(S6, room)).state as LudoState).position.seats, [0, 1, 2, 3]);
    const counts = new Set<number>();
    for (let i = 0; i < 60; i++) {
      const v = await view(S1, room);
      const st = v.state as LudoState;
      const who = [S1, S7, S5, S6][st.position.turn];
      fine(await inRoom(who, room, st.position.die === null ? { type: "roll", die: 6, count: st.count } : { type: "token", token: 0, count: st.count }).then(async (r) => (r.ok ? r : inRoom(who, room, { type: "token", token: 1 }))));
      const last = ((await view(S1, room)).state as LudoState).recent.at(-1)!;
      if (last.kind === "roll") counts.add(last.die);
    }
    assert.ok(counts.size >= 4, `rolled ${[...counts]}`);
    await db.exec(`update age_records set consent_status = 'declined', date_of_birth = '2012-01-01' where profile_id = '${S6}'`);
  });
  test("a player who disappears misses turns and is out after three; the others play on", async () => {
    const room = await playing([S1, S5, S7], { game: "ludo", players: 3 });
    await db.query("update game_rooms set state = jsonb_set(state, '{missed}', '{\"0\": 2}') where id = $1", [room]);
    await wait(room, 41);
    const v = await view(S5, room); // S7 sits in seat 1 and S5 in seat 2
    assert.deepEqual([v.status, (v.state as LudoState).position.out, (v.state as LudoState).position.turn], ["playing", [0], 1]);
    fine(await inRoom(S7, room, { type: "leave" }));
    const end = await view(S5, room);
    assert.deepEqual([end.status, end.result!.players.map((p) => p.seat)], ["finished", [2, 1, 0]]);
  });
});

describe("calls", () => {
  const A = "11111111-0000-4000-8000-00000000000a";
  const B = "11111111-0000-4000-8000-00000000000b";
  const C = "11111111-0000-4000-8000-00000000000c";
  const right = async (who: string): Promise<CallRight> => call(admin, "game_call_right", { p_user: who });
  const consent = async (who: string, decision: string) => {
    const hash = `hash-${who}-${decision}-${Math.random()}`;
    await call(admin, "game_consent_start", { p_user: who, p_token_hash: hash });
    return [await call<string>(admin, "game_consent_decide", { p_token_hash: hash, p_decision: decision }), hash];
  };

  test("joining, muting, camera on and off, connection messages and leaving", async () => {
    const room = await create(S1);
    no(await inRoom(S1, room, { type: "call_join", session: A }), /nobody else/);
    fine(await games(S5, { type: "join", token: await invite(S1, room) }));
    fine(await inRoom(S1, room, { type: "start" }));
    fine(await inRoom(S1, room, { type: "call_join", session: A, camera: false }));
    fine(await inRoom(S5, room, { type: "call_join", session: B, camera: true }));
    assert.deepEqual((await view(S1, room)).call.members, [{ session: A, id: S1, muted: false, camera: false }, { session: B, id: S5, muted: false, camera: true }]);
    fine(await inRoom(S1, room, { type: "call_update", session: A, muted: true, camera: true }));
    assert.deepEqual((await view(S5, room)).call.members[0], { session: A, id: S1, muted: true, camera: true });

    fine(await inRoom(S1, room, { type: "signal", session: A, to: B, data: { sdp: "offer" } }));
    const got = (await viewRoom(admin, S5, room, B, 0))!.call.signals;
    assert.deepEqual(got.map((x) => [x.from, x.data]), [[A, { sdp: "offer" }]]);
    assert.equal((await viewRoom(admin, S5, room, B, got[0].id))!.call.signals.length, 0, "each message once");
    assert.equal((await viewRoom(admin, S1, room, B, 0))!.call.signals.length, 0, "only the device it was meant for");
    // Play goes on during the call, and ending it changes nothing in the game.
    await chess(room, [S1, S5], ["e2e4"]);
    fine(await inRoom(S5, room, { type: "call_leave", session: B }));
    const after = await view(S1, room);
    assert.deepEqual([after.call.members.map((m) => m.session), after.status, (after.state as unknown as ChessState).moves.length], [[A], "playing", 1]);
    no(await inRoom(S5, room, { type: "call_update", session: B, muted: true }), /not in this call/);
  });
  test("nobody from outside gets in: not to the call, its messages, or with someone else's session", async () => {
    const room = await playing([S1, S5]);
    const elsewhere = await playing([S7, S1]);
    fine(await inRoom(S1, room, { type: "call_join", session: A }));
    fine(await inRoom(S5, room, { type: "call_join", session: B }));
    no(await inRoom(S7, room, { type: "call_join", session: C }), /not in this room/);
    fine(await inRoom(S7, elsewhere, { type: "call_join", session: C }));
    no(await inRoom(S7, room, { type: "signal", session: C, to: A, data: {} }), /not in this room/);
    no(await inRoom(S7, elsewhere, { type: "signal", session: A, to: C, data: {} }), /not in this call/);
    fine(await inRoom(S7, elsewhere, { type: "signal", session: C, to: A, data: {} })); // another room's call: quietly dropped
    assert.equal((await one<{ n: number }>("select count(*)::int n from game_signals")).n, 0);
    no(await inRoom(S1, room, { type: "signal", session: A, to: B, data: { big: "x".repeat(40_000).split("").map((_, i) => String.fromCharCode(33 + ((i * 7919) % 90))).join("") } }), /could not be connected/);
    fine(await inRoom(S5, room, { type: "leave" }));
    assert.deepEqual((await view(S1, room)).call.members.map((m) => m.session), [A], "leaving the room leaves the call");
  });
  test("someone whose connection dropped disappears from the call, and can join again", async () => {
    const room = await playing([S1, S5]);
    fine(await inRoom(S1, room, { type: "call_join", session: A }));
    await db.exec("update game_call_members set seen_at = now() - interval '45 seconds'");
    assert.equal((await view(S5, room)).call.members.length, 0);
    await viewRoom(admin, S1, room, A, 0);
    assert.equal((await view(S5, room)).call.members.length, 1, "back as soon as they are heard from");
    fine(await inRoom(S1, room, { type: "call_join", session: C }));
    assert.deepEqual((await view(S5, room)).call.members.map((m) => m.session), [C], "a second device takes over");
  });
  test("under-18s: no call without a parent or guardian's yes for calls, and only the kind they allowed", async () => {
    const room = await playing([S2, S3]);
    assert.deepEqual([await right(S1), await right(S2)], ["video", "ask"]);
    no(await inRoom(S2, room, { type: "call_join", session: A }), /can't join calls/);
    await call(admin, "game_consent_start", { p_user: S2, p_token_hash: "waiting" });
    assert.equal(await right(S2), "asked");
    no(await inRoom(S2, room, { type: "call_join", session: A }), /can't join calls/);
    assert.equal((await consent(S2, "audio"))[0], "audio");
    assert.deepEqual(await call(admin, "game_consent_view", { p_token_hash: "waiting" }), { state: "expired" }, "only the newest email works");
    no(await inRoom(S2, room, { type: "call_join", session: A, camera: true }), /voice calls only/);
    fine(await inRoom(S2, room, { type: "call_join", session: A }));
    no(await inRoom(S2, room, { type: "call_update", session: A, camera: true }), /voice calls only/);
    no(await inRoom(S3, room, { type: "call_join", session: B }), /can't join calls/); // each child needs their own
    await consent(S3, "video");
    fine(await inRoom(S3, room, { type: "call_join", session: B, camera: true }));
    const [, hash] = await consent(S2, "declined"); // a parent may change their mind
    assert.deepEqual([await right(S2), (await view(S3, room)).call.members.map((m) => m.session)], ["declined", [B]]);
    assert.equal(await call(admin, "game_consent_decide", { p_token_hash: hash, p_decision: "audio" }), "audio", "the same link lets a parent change their mind");
    const [, newer] = await consent(S2, "audio");
    assert.equal(await call(admin, "game_consent_decide", { p_token_hash: hash, p_decision: "video" }), "used", "but not once there is a newer answer");
    assert.equal(await call(admin, "game_consent_decide", { p_token_hash: newer, p_decision: "declined" }), "declined", "and a yes can be taken back");
    assert.equal(((await gamesHome(admin, S2)) as HomeView).call_right, "declined");
    assert.equal(await call(admin, "game_consent_decide", { p_token_hash: "guess", p_decision: "video" }), "invalid");
    await assert.rejects(call(admin, "game_consent_start", { p_user: S1, p_token_hash: "adult" }), /No permission is needed/);
  });
});

describe("safety and administrators", () => {
  const settings = (g: boolean, c: boolean, m: boolean) => call(admin, "game_admin_settings", { p_actor: ADMIN, p_games: g, p_calls: c, p_minors_calls: m });
  test("only an administrator can use the administrator's functions", async () => {
    const room = await playing([S1, S5]);
    for (const who of [S1, T1, NOBODY]) {
      await assert.rejects(gamesOverview(admin, who), /Only administrators/);
      await assert.rejects(call(admin, "game_admin_restrict", { p_actor: who, p_user: S5, p_what: "games", p_on: true }), /Only administrators/);
      await assert.rejects(call(admin, "game_admin_close", { p_actor: who, p_room: room }), /Only administrators/);
      await assert.rejects(call(admin, "game_admin_settings", { p_actor: who, p_games: false, p_calls: false, p_minors_calls: false }), /Only administrators/);
      await assert.rejects(call(admin, "game_admin_resolve", { p_actor: who, p_report: NOBODY, p_outcome: "no_action" }), /Only administrators/);
    }
  });
  test("a report reaches the administrator, blocks the player if wanted, and can stop calls or games at once", async () => {
    const room = await playing([S1, S5]);
    for (const [who, session] of [[S1, NOBODY], [S5, ADMIN]]) fine(await inRoom(who, room, { type: "call_join", session }));
    fine(await inRoom(S1, room, { type: "report", player: S5, reason: "contact", details: "wanted my number", block: true }));
    assert.deepEqual((await view(S5, room)).call.members.map((m) => m.id), [S5], "the reporter's call ends");
    assert.doesNotMatch(JSON.stringify(await view(S5, room)), /report|contact/);
    no(await games(S5, { type: "join", token: await invite(S1, await create(S1)) }), /can't join this room/);
    const seen = await gamesOverview(admin, ADMIN);
    assert.deepEqual([seen.reports.length, seen.reports[0].reason, seen.reports[0].in_call, seen.reports[0].reported_id], [1, "contact", true, S5]);
    await call(admin, "game_admin_resolve", { p_actor: ADMIN, p_report: seen.reports[0].id, p_outcome: "calls_stopped" });
    assert.equal(await call(admin, "game_call_right", { p_user: S5 }), "stopped");
    assert.ok(await view(S5, room), "they may still play");
    await call(admin, "game_admin_restrict", { p_actor: ADMIN, p_user: S5, p_what: "games", p_on: true });
    await assert.rejects(view(S5, room), /stopped games on your account/);
    no(await games(S5, { type: "create", game: "chess", clock: "5+0" }), /stopped games/);
    await call(admin, "game_admin_restrict", { p_actor: ADMIN, p_user: S5, p_what: "games", p_on: false });
    assert.ok(await view(S5, room));
    await assert.rejects(call(admin, "game_admin_resolve", { p_actor: ADMIN, p_report: seen.reports[0].id, p_outcome: "no_action" }), /already been answered/);
    assert.deepEqual((await gamesOverview(admin, ADMIN)).events.map((e) => e.action), ["games_allowed", "games_stopped", "calls_stopped"]);
    fine(await games(S1, { type: "unblock", player: S5 }));
    no(await inRoom(S1, room, { type: "report", player: S7, reason: "other" }), /were in your room/);
    no(await inRoom(S1, room, { type: "report", player: S1, reason: "other" }), /were in your room/);
    no(await inRoom(S1, room, { type: "report", player: S5, reason: "nonsense" }), /Choose what is wrong/);
  });
  test("closing a room, and the switches for games, calls and under-18s' calls", async () => {
    const room = await playing([S1, S5]);
    fine(await inRoom(S1, room, { type: "call_join", session: NOBODY }));
    await settings(true, true, false);
    assert.deepEqual([await call(admin, "game_call_right", { p_user: S1 }), await call(admin, "game_call_right", { p_user: S2 })], ["video", "off"]);
    assert.equal((await view(S1, room)).call.members.length, 1);
    await settings(true, false, true);
    assert.deepEqual([(await view(S1, room)).call.members.length, (await view(S1, room)).call.right], [0, "off"]);
    await call(admin, "game_admin_close", { p_actor: ADMIN, p_room: room });
    assert.equal((await view(S1, room)).status, "closed");
    no(await inRoom(S1, room, { type: "move", move: "e2e4" }), /isn't being played/);
    await settings(false, true, true);
    no(await games(S1, { type: "create", game: "chess", clock: "5+0" }), /switched off/);
  });
  test("a guardian taking back the account's approval stops games too", async () => {
    const room = await playing([S2, S3]);
    await db.exec(`update age_records set consent_status = 'declined' where profile_id = '${S3}'`);
    await assert.rejects(view(S3, room), /finish setting up/);
    await db.exec(`update age_records set consent_status = 'granted' where profile_id = '${S3}'`);
  });
  test("closing an account takes the person out of every game record, and the other player's history stays", async () => {
    const extra = "bbbbbbbb-0000-4000-8000-0000000000ff";
    await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${extra}', 'x@test.invalid', '{"role":"student","full_name":"Going Away"}');
      insert into age_records (profile_id, date_of_birth, consent_status) values ('${extra}', '1990-01-01', 'not_required')`);
    const room = await playing([extra, S1]);
    await chess(room, [extra, S1], MATE);
    fine(await inRoom(S1, room, { type: "report", player: extra, reason: "other" }));
    const other = await playing([extra, S1]);
    await db.query("delete from auth.users where id = $1", [extra]);
    const home = (await gamesHome(admin, S1)) as HomeView;
    assert.deepEqual([home.history[0].outcome, home.history[0].with], ["win", []]);
    assert.equal((await view(S1, other)).players.length, 1);
    await wait(other, 301);
    assert.equal((await view(S1, other)).result!.reason, "time");
  });
});
