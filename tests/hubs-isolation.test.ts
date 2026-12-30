// Hubs & Communities must leave what was there alone: the migration on a database that is already in use, the new code on
// a database without the migration, and a problem in the hubs part while an account is being closed.

import { before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { as, readMigration } from "./helpers/db";
import { fakeAdmin, fakeUserClient } from "./helpers/fake-admin";
import { constraints, everything, query, used } from "./helpers/in-use";
import { ID } from "./helpers/seed";

const MIGRATION = "0042_hubs_and_communities.sql";
const ROLLBACK = readFileSync("supabase/rollback/0042_hubs_and_communities_rollback.sql", "utf8");
/** What the database answers about activities, for everyone. */
const answers = (d: PGlite) => as(d, "service", async () => [
  await query(d, "select s.id a, t.id b, messaging_relationship(s.id, t.id) r, messaging_active_subscription(s.id, t.id) e from profiles s, profiles t order by 1, 2"),
  await query(d, "select t.id, r.* from profiles t, lateral progress_roster(t.id) r order by 1, 2, 5"),
  await query(d, "select * from payment_attention_items()"),
]);

test("on a database in use, nothing that was there changes, and undoing it puts back every rule", async () => {
  const d = await used();
  const [was, rules, said] = [await everything(d), await constraints(d), await answers(d)];
  assert.ok(was.rows.subscriptions.length >= 7 && was.rows.wallet_ledger.length > 0 && was.rows.progress_entries.length === 1 && was.rows.conversations.length === 1);

  await d.exec(readMigration(MIGRATION));
  assert.deepEqual(await everything(d), was, "after the migration");
  assert.deepEqual(await answers(d), said);
  const now = await constraints(d);
  const changed = [...new Set([...rules.keys(), ...now.keys()])].filter((k) => rules.get(k) !== now.get(k)).sort();
  assert.deepEqual(changed, [
    "live_sessions live_sessions_hub_id_fkey", "live_sessions live_sessions_kind_check", "live_sessions live_sessions_one_parent",
    "subscriptions subscriptions_hub_id_fkey", "subscriptions subscriptions_one_parent", "subscriptions subscriptions_student_id_hub_id_key",
    "video_streams video_streams_bucket_check",
  ], "only rules that had to learn about hubs");

  await d.exec(ROLLBACK);
  assert.deepEqual(await everything(d), was, "after undoing it");
  assert.deepEqual(await constraints(d), rules);
  assert.deepEqual(await answers(d), said);
  assert.equal((await query(d, `select 1 from information_schema.columns where column_name = 'hub_id' or table_name like 'hub%'`)).length, 0);
});

// ---- The app

let db: PGlite;
let visitor: string | null = null;
let broken = false;
let getActiveEnrolments: typeof import("../lib/active-enrolments").getActiveEnrolments;
let service: typeof import("../lib/hubs/service");
let deleteMyAccount: (c: string) => Promise<{ ok: boolean; message?: string }>;
let stkPush: (r: Request) => Promise<Response>;

const admin = () => {
  const base = fakeAdmin(db);
  return Object.assign(base, {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      if (broken && fn === "hub_remove_user") return { data: null, error: { message: "database is busy", code: "57014" } };
      const r = await fakeAdmin(db).rpc(fn as never, args as never) as { data: unknown; error: { message: string; code?: string } | null };
      if (r.error && /function .* does not exist/.test(r.error.message)) r.error.code = "PGRST202"; // as Supabase answers
      return r;
    },
    storage: { from: () => ({ remove: async () => ({ error: null }), list: async () => ({ data: [], error: null }) }) },
    auth: { admin: { updateUserById: async () => ({ error: null }), deleteUser: async (id: string) => (await db.query("delete from auth.users where id = $1", [id]), { error: null }) } },
  });
};
before(async () => {
  Object.assign(process.env, {
    MPESA_ENV: "sandbox", MPESA_CONSUMER_KEY: "test", MPESA_CONSUMER_SECRET: "test", MPESA_SHORTCODE: "174379", MPESA_PASSKEY: "test",
    MPESA_CALLBACK_SECRET: "test-callback-secret", MPESA_CALLBACK_URL: "https://example.invalid/api/mpesa/callback/test-callback-secret",
  });
  mock.method(console, "error", () => {});
  const nothing = async () => {};
  mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
  mock.module("next/navigation", { namedExports: { redirect: nothing, notFound: nothing } });
  mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fakeUserClient(db, visitor) } });
  mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: admin } });
  mock.module("@/lib/messages/service", { namedExports: { removeUserMessaging: nothing } });
  mock.module("@/lib/avatars/service", { namedExports: { removeUserAvatars: nothing } });
  ({ getActiveEnrolments } = await import("../lib/active-enrolments"));
  service = await import("../lib/hubs/service");
  ({ deleteMyAccount } = (await import("../app/account/actions")) as unknown as { deleteMyAccount: typeof deleteMyAccount });
  ({ POST: stkPush } = await import("../app/api/mpesa/stkpush/route"));
});
const enrolments = (id: string) => getActiveEnrolments(fakeUserClient(db, id) as never, id);

test("without the migration, activities and lessons still load, payments still answer and accounts still close", async () => {
  db = await used();
  assert.deepEqual((await enrolments(ID.S7)).map((e) => e.title), ["Football club"]);
  assert.deepEqual((await enrolments(ID.S1)).map((e) => e.title).sort(), ["Football club", "Fractions"]);
  assert.deepEqual(await service.getActiveHubs(admin() as never, ID.S7), []);
  assert.deepEqual(await service.hubTitles(admin() as never, []), new Map());
  const [live] = await query(db, "select id from live_sessions where kind = 'activity'");
  assert.equal(await service.hubLiveClass(admin() as never, ID.S7, String(live.id)), null);
  await db.exec("insert into platform_settings (key, value) values ('payments_enabled', 'true') on conflict (key) do update set value = 'true'");
  visitor = ID.S7;
  const asked = async (body: object) => (await stkPush(new Request("http://x", { method: "POST", body: JSON.stringify({ phoneNumber: "254700000000", ...body }) }))).status;
  assert.equal(await asked({ activityId: ID.A1 }), 409, "already enrolled");
  assert.equal(await asked({ hubId: ID.A1 }), 404);
  for (const id of [ID.S2, ID.S7, ID.T4]) {
    visitor = id;
    assert.deepEqual(await deleteMyAccount("DELETE"), { ok: true }, id);
  }
});

test("a problem in the hubs part leaves an account exactly as it was, and trying again finishes it", async () => {
  db = await used();
  await db.exec(readMigration(MIGRATION));
  for (const id of [ID.S7, ID.S2, ID.T4]) {
    visitor = id;
    const was = [await everything(db), await query(db, "select * from auth.users order by id")];
    broken = true;
    assert.equal((await deleteMyAccount("DELETE")).ok, false);
    assert.deepEqual([await everything(db), await query(db, "select * from auth.users order by id")], was);
    broken = false;
    assert.deepEqual(await deleteMyAccount("DELETE"), { ok: true });
  }
});

test("a paid place in a hub is listed on its own, never as an activity", async () => {
  db = await used();
  await db.exec(readMigration(MIGRATION));
  const was = await enrolments(ID.S7);
  await db.exec(`set session_replication_role = replica;
    insert into hubs (id, organiser_id, kind, category_id, title, summary, audience, min_age, price, billing, status, approved_at)
      select '${ID.L4}', '${ID.T2}', kind, id, 'Chess evenings', 'Friendly games for everyone.', 'all', 0, 300, 'month', 'published', now() from hub_categories where name = 'Chess';
    insert into subscriptions (student_id, hub_id, teacher_id, status) values ('${ID.S7}', '${ID.L4}', '${ID.T2}', 'active');
    reset session_replication_role;`);
  assert.deepEqual(await enrolments(ID.S7), was);
  assert.deepEqual((await service.getActiveHubs(admin() as never, ID.S7)).map(({ title, href, note }) => ({ title, href, note })), [{ title: "Chess evenings", href: `/student/hubs/${ID.L4}`, note: null }]);
});

test("the private-message rule and every other earlier function are not touched by the migration", () => {
  const sql = readMigration(MIGRATION).replace(/--.*$/gm, "");
  assert.doesNotMatch(sql, /create or replace function|drop function|drop table|drop policy|messaging_/i);
  assert.doesNotMatch(sql, /\b(update|delete from|truncate)\s+(subscriptions|activities|lessons|payment_transactions|wallet_ledger|teacher_profiles)\b/i);
});
