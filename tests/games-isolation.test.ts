// The Games Centre must leave everything else alone, and its web addresses must answer only the right people: the
// migration and its undo on a database already in use, the notices to browsers, the requests, and the guardian's email.

import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { sharedPath } from "../lib/share/rules";
import { as, createTestDb, migrationFiles, readMigration } from "./helpers/db";
import { fakeAdmin, fakeUserClient } from "./helpers/fake-admin";
import { constraints, everything, query, used } from "./helpers/in-use";
import { ID, seedWorld } from "./helpers/seed";

const MIGRATION = "0044_games_centre.sql";
const ROLLBACK = readFileSync("supabase/rollback/0044_games_centre_rollback.sql", "utf8");

/** Everything in the database, hubs included; `games` leaves out the Games Centre's own additions. */
async function all(d: PGlite) {
  const e = await everything(d);
  const mine = (x: unknown) => /game_/.test(JSON.stringify(x));
  const hubRows: Record<string, unknown[]> = {};
  for (const { t } of await query(d, "select table_name t from information_schema.tables where table_schema = 'public' and table_name like 'hub%' order by 1")) hubRows[String(t)] = await query(d, `select to_jsonb(x) r from ${t} x order by 1`);
  return {
    hubRows,
    rows: Object.fromEntries(Object.entries(e.rows).filter(([t]) => !t.startsWith("game_"))),
    functions: e.functions.filter((f) => !String(f.n).startsWith("game_")),
    hubFunctions: await query(d, "select oid::regprocedure::text n, pg_get_functiondef(oid) f, proacl::text a from pg_proc where pronamespace = 'public'::regnamespace and proname like '%hub%' order by 1"),
    policies: e.policies.filter((x) => !mine(x)), triggers: e.triggers.filter((x) => !mine(x)),
    grants: e.grants.filter((x) => !String(x.table_name).startsWith("game_")), columns: e.columns.filter((x) => !String(x.table_name).startsWith("game_")),
    constraints: [...(await constraints(d))].filter(([k]) => !k.startsWith("game_")),
  };
}

const REALTIME = `create schema realtime;
  create table realtime.messages (id bigserial primary key, topic text, extension text, payload jsonb, event text, private boolean);
  alter table realtime.messages enable row level security;
  grant usage on schema realtime to authenticated, anon; grant select, insert on realtime.messages to authenticated, anon; grant usage on sequence realtime.messages_id_seq to authenticated, anon;
  create function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('realtime.topic', true), '') $$;
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as $$ insert into realtime.messages (payload, event, topic, private, extension) values (payload, event, topic, private, 'broadcast') $$;`;

test("on a database in use, nothing that was there changes, and undoing it leaves no trace", async () => {
  const d = await used();
  for (const f of migrationFiles().filter((f) => f > "0042" && f < "0044")) await d.exec(readMigration(f));
  await d.exec(REALTIME);
  const was = await all(d);
  assert.ok(was.rows.subscriptions.length >= 7 && was.rows.wallet_ledger.length > 0 && was.rows.conversations.length === 1);
  await d.exec(readMigration(MIGRATION));
  assert.deepEqual(await all(d), was, "after the migration");
  assert.equal((await query(d, "select 1 from pg_policies where schemaname = 'realtime'")).length, 1);
  await d.exec(ROLLBACK);
  assert.deepEqual(await all(d), was, "after undoing it");
  assert.equal((await query(d, `select 1 from pg_class where relname like 'game\\_%' union all select 1 from pg_proc where proname like 'game\\_%' union all select 1 from pg_policies where schemaname = 'realtime'`)).length, 0);
  await d.exec(readMigration(MIGRATION)); // and it can be put back
});

// ---- The app

const SITE = "https://practice.example";
let db: PGlite;
let visitor: string | null = null;
let mailFails = false;
const mails: { to: string; subject: string; text: string; html: string }[] = [];
let went = "";
let games: typeof import("../app/api/games/route");
let room: typeof import("../app/api/games/[roomId]/route");
let consent: typeof import("../lib/games/consent");
let decideGameCalls: (f: FormData) => Promise<void>;

before(async () => {
  mock.method(console, "error", () => {});
  mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({ ...fakeUserClient(db, visitor), auth: { getUser: async () => ({ data: { user: visitor ? { id: visitor } : null } }) } }) } });
  mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => fakeAdmin(db) } });
  mock.module("@/lib/mailer", { namedExports: { isMailerConfigured: () => true, sendMail: async (m: (typeof mails)[number]) => { if (mailFails) throw new Error("down"); mails.push(m); } } });
  mock.module("next/navigation", { namedExports: { redirect: (to: string) => { went = to; } } });
  games = await import("../app/api/games/route");
  room = await import("../app/api/games/[roomId]/route");
  consent = await import("../lib/games/consent");
  ({ decideGameCalls } = await import("../app/guardian/games/actions"));
  db = await createTestDb();
  await seedWorld(db);
  await db.exec(`update age_records set consent_status = 'granted' where profile_id = '${ID.S3}'`);
});
beforeEach(async () => {
  visitor = null; mailFails = false; mails.length = 0; went = "";
  await db.exec("delete from auth_rate_limits; delete from game_rooms; delete from game_call_consents");
});
const ask = async (body: string | object, origin: string | null = SITE) => {
  const r = await games.POST(new Request(`${SITE}/api/games`, { method: "POST", headers: { host: "practice.example", ...(origin && { origin }) }, body: typeof body === "string" ? body : JSON.stringify(body) }));
  return { status: r.status, cache: r.headers.get("cache-control"), ...(await r.json()) } as { status: number; cache: string; ok: boolean; message?: string; room?: string };
};
const look = async (id: string) => {
  const r = await room.GET(new Request(`${SITE}/api/games/${id}`), { params: Promise.resolve({ roomId: id }) });
  return { status: r.status, text: await r.text() };
};
const NEW = { type: "create", game: "chess", clock: "5+0" };

test("requests: only signed-in students, and only from our own pages", async () => {
  assert.equal((await ask(NEW)).status, 401, "signed out");
  visitor = ID.S1;
  for (const origin of [null, "null", "https://evil.example", "http://practice.example.evil.example", "nonsense"]) assert.equal((await ask(NEW, origin)).status, 400, String(origin));
  for (const body of ["", "not json", "[]", "null", "7", JSON.stringify({ ...NEW, pad: "x".repeat(70_000) })]) assert.equal((await ask(body)).status, 400);
  for (const body of [{}, { type: "constructor" }, { type: "__proto__" }, { type: 5 }, { ...NEW, game: "poker" }, { ...NEW, clock: "constructor" }, { type: "join", token: { a: 1 } }]) assert.equal((await ask(body)).ok, false, JSON.stringify(body));
  assert.equal((await db.query("select 1 from game_rooms")).rows.length, 0);
  const made = await ask(NEW);
  assert.ok(made.ok && made.room && made.cache === "no-store");
  for (const [who, sees] of [[ID.S1, true], [ID.S5, false], [ID.T1, false], [ID.ADMIN, false], [null, false]] as const) {
    visitor = who;
    const r = await look(made.room!);
    assert.equal(r.status === 200 && r.text.includes('"ok":true'), sees, String(who));
    if (!sees) assert.ok(!r.text.includes("players"));
  }
  visitor = ID.S1;
  assert.ok((await look("not-a-room")).text.includes('"ok":false'));
  visitor = ID.T1;
  assert.equal((await ask(NEW)).ok, false);
});

test("browsers hear only that their own room changed, never what, and can send nothing", async () => {
  const d = await createTestDb({ upTo: "0043_zzz" });
  await d.exec(REALTIME);
  await d.exec(readMigration(MIGRATION));
  await seedWorld(d);
  const { askGames } = await import("../lib/games/requests");
  const made = (await askGames(fakeAdmin(d) as never, ID.S1, NEW)) as { room: string };
  const topic = `game:${made.room}`;
  await d.query("select game_ping($1)", [made.room]);
  const sent = (await d.query<{ payload: object; event: string; private: boolean; topic: string }>("select payload, event, private, topic from realtime.messages")).rows;
  assert.ok(sent.length > 0);
  for (const m of sent) assert.deepEqual(m, { payload: {}, event: "changed", private: true, topic });
  const heard = (who: string) => as(d, { id: who }, async () => {
    await d.query("select set_config('realtime.topic', $1, false)", [topic]);
    return (await d.query("select 1 from realtime.messages")).rows.length > 0;
  });
  assert.deepEqual([await heard(ID.S1), await heard(ID.S5), await heard(ID.T1)], [true, false, false]);
  await assert.rejects(as(d, { id: ID.S1 }, () => d.query("insert into realtime.messages (topic, extension, event) values ($1, 'broadcast', 'changed')", [topic])), /row-level security/);
});

test("after signing in, an invited student comes back to the invitation and nowhere else", () => {
  const token = "0f8fad5b-d9cb-469f-a165-70867728950e";
  assert.equal(sharedPath(`/game/${token}`), `/game/${token}`);
  for (const bad of [`/game/${token}/x`, `/game/${token}?next=//evil.example`, `//evil.example/game/${token}`, `/game/../admin`, "/game/", `/games/${token}`]) assert.equal(sharedPath(bad), null, bad);
});

test("a guardian's yes by email opens calls; a failed email counts for nothing; three emails a day", async () => {
  const admin = fakeAdmin(db) as never;
  const form = (token: string, decision: string) => { const f = new FormData(); f.set("token", token); f.set("decision", decision); return f; };
  mailFails = true;
  assert.equal((await consent.askGuardianAboutCalls(admin, ID.S3)).ok, false);
  assert.equal((await db.query("select 1 from game_call_consents")).rows.length, 0, "nothing is left waiting");
  mailFails = false;
  const sent = await consent.askGuardianAboutCalls(admin, ID.S3);
  assert.ok(sent.ok && sent.sentTo.includes("•"), JSON.stringify(sent));
  const guardian = (await db.query<{ e: string }>("select guardian_email e from age_records where profile_id = $1", [ID.S3])).rows[0].e;
  assert.deepEqual(mails.map((m) => m.to), [guardian]);
  const token = /token=([\w-]+)/.exec(mails[0].text)![1];
  assert.equal((await db.query("select 1 from game_call_consents c where c::text like '%' || $1 || '%'", [token])).rows.length, 0, "the secret itself is never stored");
  for (const [t, d] of [["wrong", "video"], [token, "everything"], [token, ""]]) {
    await decideGameCalls(form(t, d));
    assert.match(went, /r=invalid/);
  }
  await decideGameCalls(form(token, "audio"));
  assert.doesNotMatch(went, /invalid|error/);
  const { gamesHome } = await import("../lib/games/service");
  assert.equal(((await gamesHome(admin, ID.S3)) as { call_right: string }).call_right, "audio");
  await consent.askGuardianAboutCalls(admin, ID.S3);
  const late = await consent.askGuardianAboutCalls(admin, ID.S3);
  assert.ok(!late.ok && /tomorrow/.test(late.message));
  assert.equal((await consent.askGuardianAboutCalls(admin, ID.S1)).ok, false, "an adult needs nobody's yes");
});
