// Migration 0042 on a database where 0037 (video qualities, a paid service that is optional) was never run, as on the
// live one: it applies, works, can be undone, and keeps nothing if any part of it fails.

import { before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import * as nextServer from "next/server";
import { as, readMigration } from "./helpers/db";
import { fakeAdmin, fakeUserClient } from "./helpers/fake-admin";
import { constraints, everything, query, used } from "./helpers/in-use";
import { completeVerified } from "./helpers/payments";
import { ID } from "./helpers/seed";

const SQL = readMigration("0042_hubs_and_communities.sql");
const ROLLBACK = readFileSync("supabase/rollback/0042_hubs_and_communities_rollback.sql", "utf8");
const VIDEO_TABLE = readMigration("0037_video_streams.sql");
/** The statement 0042's own comment says to run when 0037 comes later. */
const LATER = /--   (alter table video_streams [^\n]*)\r?\n--\s+(add constraint [^\n]*;)/.exec(SQL)!.slice(1).join(" ");

const state = async (d: PGlite) => [await everything(d), await constraints(d)];
const traces = (d: PGlite) => query(d, `select column_name::text from information_schema.columns where table_schema = 'public' and (column_name = 'hub_id' or table_name like 'hub%')
  union all select proname::text from pg_proc where pronamespace = 'public'::regnamespace and proname like '%hub%' union all select id from storage.buckets where id = 'hub-files'`);

test("it applies, changes nothing that was there, and undoing it puts back every rule", async () => {
  const d = await used({ videoTable: false });
  assert.equal((await query(d, "select to_regclass('public.video_streams') t"))[0].t, null);
  const [was, rules] = await state(d);
  await d.exec(SQL);
  assert.deepEqual(await everything(d), was);
  assert.equal((await query(d, "select to_regclass('public.video_streams') t"))[0].t, null, "it doesn't bring in the video service");
  await d.exec(ROLLBACK);
  assert.deepEqual(await state(d), [was, rules]);
});

test("if any part fails, nothing of it is kept, whether it is sent whole or piece by piece", async () => {
  const d = await used({ videoTable: false });
  const was = await state(d);
  const untouched = async (why: string) => {
    await d.exec("rollback"); // as when the editor's connection ends
    assert.deepEqual(await state(d), was, why);
    assert.deepEqual(await traces(d), [], why);
  };
  const parts = SQL.split(/\ncommit;\s*$/);
  assert.equal(parts.length, 2, "the file ends with its only commit");
  assert.equal(SQL.match(/^(begin|commit);$/gm)!.join(" "), "begin; commit;");
  assert.doesNotMatch(SQL.slice(0, SQL.search(/^begin;$/m)).replace(/--.*$/gm, ""), /\S/, "nothing comes before begin");

  await assert.rejects(d.exec(`${parts[0]}\nselect 1 / 0;\ncommit;`), /division by zero/);
  await untouched("a failure on the last line");

  // An editor that sends statements one at a time and carries on: the commit then keeps nothing.
  await d.exec(parts[0]);
  await assert.rejects(d.exec("select 1 / 0"));
  await assert.rejects(d.exec("create table hub_late (id int)"), /aborted/);
  await d.exec("commit");
  await untouched("a failure followed by commit");

  // A real cause: a rule it replaces is missing, halfway through the file.
  await d.exec("alter table live_sessions rename constraint live_sessions_one_parent to something_else");
  await assert.rejects(d.exec(SQL), /live_sessions_one_parent/);
  await d.exec("rollback; alter table live_sessions rename constraint something_else to live_sessions_one_parent");
  await untouched("a missing rule");

  await d.exec(SQL);
  assert.ok((await traces(d)).length > 50, "and then it can be run again");
  await assert.rejects(d.exec(SQL), /already exists/);
  await d.exec("rollback");
  assert.ok((await traces(d)).length > 50, "a second run by mistake changes nothing");
});

test("0037 can be run later, with the statement given in 0042", async () => {
  const [later, usual] = [await used({ videoTable: false }), await used()];
  await later.exec(SQL);
  await later.exec(VIDEO_TABLE);
  const add = (bucket: string) => later.query("insert into video_streams (bucket, storage_path) values ($1, 'x')", [bucket]);
  await assert.rejects(add("hub-files"), /video_streams_bucket_check/);
  await later.exec(LATER);
  for (const bucket of ["hub-files", "lesson-materials", "activity-materials"]) await add(bucket);
  await assert.rejects(add("avatars"), /video_streams_bucket_check/);
  await usual.exec(SQL);
  assert.deepEqual(await constraints(later), await constraints(usual), "the same as when 0037 came first");
  await later.exec(ROLLBACK);
  assert.deepEqual((await query(later, "select bucket from video_streams order by 1")).map((r) => r.bucket), ["activity-materials", "lesson-materials"]);
});

// ---- The app on such a database

let db: PGlite;
let visitor: string | null = null;
const afterwards: (() => unknown)[] = [];
let logged: string[] = [];
const files = new Set<string>();
let actions: typeof import("../lib/hubs/actions");
let service: typeof import("../lib/hubs/service");
const admin = () => Object.assign(fakeAdmin(db), {
  storage: { from: () => ({
    createSignedUploadUrl: async (path: string) => ({ data: { path, token: "t" }, error: null }),
    createSignedUrls: async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: files.has(path) ? `https://files.invalid/${path}` : null })), error: null }),
    list: async (folder: string, o: { search: string }) => ({ data: files.has(`${folder}/${o.search}`) ? [{ name: o.search, metadata: { size: 100 } }] : [], error: null }),
    remove: async (paths: string[]) => (paths.forEach((p) => files.delete(p)), { error: null }),
  }) },
}) as unknown as import("../lib/hubs/service").Admin;

before(async () => {
  mock.method(console, "error", (...a: unknown[]) => { logged.push(a.join(" ")); });
  mock.module("next/server", { namedExports: { ...nextServer, after: (run: () => unknown) => { afterwards.push(run); } } });
  mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
  mock.module("next/navigation", { namedExports: { redirect: () => {}, notFound: () => { throw new Error("not found"); } } });
  mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fakeUserClient(db, visitor) } });
  mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: admin } });
  mock.module("@/lib/mailer", { namedExports: { isMailerConfigured: () => false, sendMail: async () => {} } });
  actions = await import("../lib/hubs/actions");
  service = await import("../lib/hubs/service");
});
const by = <T>(who: string, run: () => Promise<T>) => ((visitor = who), run());

for (const bunny of [false, true]) {
  test(`a paid video works from upload to purchase to undo${bunny ? ", even with the video service's settings filled in" : ""}`, async () => {
    for (const key of ["LIBRARY_ID", "API_KEY", "CDN_HOST", "TOKEN_KEY"]) {
      if (bunny) process.env[`BUNNY_STREAM_${key}`] = "test";
      else delete process.env[`BUNNY_STREAM_${key}`];
    }
    const outside = mock.method(globalThis, "fetch", async () => { throw new Error("nothing should be sent"); });
    logged = [];
    db = await used({ videoTable: false });
    await db.exec(SQL);
    const was = await everything(db);
    const [{ id: category }] = await query(db, "select id from hub_categories where name = 'Videos'");
    const form = new FormData();
    for (const [k, v] of Object.entries({ kind: "shop", categoryId: String(category), title: "Karate at home", summary: "Ten short lessons to follow.", description: "Friendly lessons for everyone.", audience: "all", billing: "one-time", price: "600", rights: "yes" })) form.set(k, v);
    const made = await by(ID.T1, () => actions.saveHubForm(null, form));
    assert.ok(made.ok, JSON.stringify(made));

    const video = { name: "Lesson one.mp4", size: 100, type: "video/mp4" };
    const upload = async () => {
      const start = await by(ID.T1, () => actions.prepareHubUpload(made.id, "material", video));
      assert.ok(start.ok);
      files.add(start.path);
      assert.deepEqual(await by(ID.T1, () => actions.finishHubUpload(made.id, "material", start.path, video)), { ok: true });
    };
    await upload();
    await upload();
    const mine = (await service.manageHub(admin(), ID.T1, made.id))!.materials!;
    assert.equal(mine.length, 2);
    assert.deepEqual(await by(ID.T1, () => actions.removeMaterial(made.id, mine[0].id)), { ok: true });
    assert.ok((await by(ID.T1, () => actions.hubAction(made.id, "submit"))).ok);
    assert.ok((await by(ID.ADMIN, () => actions.reviewHub(made.id, "approve", ""))).ok);

    assert.ok((await by(ID.S1, () => actions.joinHub(made.id, false))).ok);
    await as(db, { id: ID.S1 }, () => db.query("insert into subscriptions (student_id, hub_id, teacher_id, status) values ($1, $2, $3, 'pending_payment')", [ID.S1, made.id, ID.T1]));
    const [sub] = await query(db, "select id from subscriptions where hub_id is not null");
    const { rows: [p] } = await db.query<{ id: string }>("insert into payment_transactions (subscription_id, student_id, teacher_id, amount, provider, status) values ($1, $2, $3, 600, 'mpesa', 'pending') returning id", [sub.id, ID.S1, ID.T1]);
    const paid = await completeVerified(db, p.id, { callbackAmount: 600 });
    assert.ok(paid.ok);
    assert.deepEqual([Number(paid.rows[0].teacher_share), Number(paid.rows[0].platform_share)], [420, 180]);

    const seen = await service.viewHub(admin(), ID.S1, made.id);
    assert.ok(seen && !seen.not_for_your_age && seen.access);
    assert.match(seen.materials![0].url!, /^https:\/\/files\.invalid\//);
    assert.equal(seen.materials![0].stream, undefined, "it plays as uploaded");
    assert.ok(afterwards.length > 0);
    for (const run of afterwards.splice(0)) await run();
    assert.equal(outside.mock.callCount(), 0);
    if (!bunny) assert.deepEqual(logged, []);

    const now = await everything(db);
    for (const t of ["activities", "lessons", "live_sessions"]) assert.deepEqual(now.rows[t], was.rows[t], t);
    const text = (rows: unknown[]) => rows.map((r) => JSON.stringify(r));
    for (const t of ["subscriptions", "payment_transactions", "wallet_ledger"]) for (const r of text(was.rows[t])) assert.ok(text(now.rows[t]).includes(r), t);
    await assert.rejects(db.exec(ROLLBACK), /can't be undone/);
    await db.exec("rollback");
    assert.deepEqual(await everything(db), now, "a refused undo changes nothing");
    outside.mock.restore();
  });
}
