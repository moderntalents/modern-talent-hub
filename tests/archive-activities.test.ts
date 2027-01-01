// Archiving an activity draft that students have used: it leaves the coach's list, and no record is lost. The app's
// real actions run against the real database rules.

import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { as, createTestDb, readMigration, rejects } from "./helpers/db";
import { fakeAdmin, fakeUserClient } from "./helpers/fake-admin";
import { constraints, everything, query, used } from "./helpers/in-use";
import { ID, seedWorld } from "./helpers/seed";

const MIGRATION = "0043_archive_activities.sql";
const ROLLBACK = readFileSync("supabase/rollback/0043_archive_activities_rollback.sql", "utf8");

let db: PGlite;
let actor: string | null;
let actions: typeof import("../app/teacher/draft-actions");

before(async () => {
  mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
  mock.module("next/navigation", { namedExports: { RedirectType: { replace: "replace" }, redirect: (to: string) => { throw new Error(`redirect ${to}`); } } });
  mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fakeUserClient(db, actor) } });
  mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => fakeAdmin(db) } });
  actions = await import("../app/teacher/draft-actions");
});
beforeEach(() => void mock.method(console, "error", () => {}));

const world = async (o?: Parameters<typeof createTestDb>[0]) => {
  db = await createTestDb(o);
  await seedWorld(db);
  await db.exec(`update activities set status = 'draft' where id = '${ID.A1}'`);
};
const archived = async (id: string) => (await query(db, `select archived_at is not null a from activities where id = '${id}'`))[0].a;

test("a used draft can't be deleted; it is archived and brought back with every record", async () => {
  await world();
  actor = ID.T2;
  const before = await query(db, "select * from subscriptions order by id");
  const answer = await actions.deleteDraft("activity", ID.A1);
  assert.ok(answer.used && /can't be deleted/.test(answer.error), "the page knows to offer the archive");

  assert.deepEqual(await actions.setActivityArchived(ID.A1, true), {});
  assert.equal(await archived(ID.A1), true);
  assert.equal((await as(db, { id: ID.S1 }, () => db.query("select 1 from activities where id = $1", [ID.A1]))).rows.length, 0, "hidden from its student");
  assert.ok((await actions.deleteDraft("activity", ID.A1)).used, "still protected");

  assert.deepEqual(await actions.setActivityArchived(ID.A1, false), {});
  assert.equal(await archived(ID.A1), false);
  assert.deepEqual(await query(db, "select * from subscriptions order by id"), before);
});

test("only its own coach can archive it, and only while it is a draft", async () => {
  // In the database of the test above, where everything was put back.
  for (const who of [ID.T4, ID.S1, null]) {
    actor = who;
    assert.ok((await actions.setActivityArchived(ID.A1, true)).error);
  }
  actor = ID.T4;
  assert.ok((await actions.setActivityArchived(ID.A2, true)).error, "published");
  assert.deepEqual([await archived(ID.A1), await archived(ID.A2)], [false, false]);

  actor = ID.T2;
  await actions.setActivityArchived(ID.A1, true);
  assert.ok(await rejects(db, { id: ID.T2 }, `update activities set status = 'published' where id = '${ID.A1}'`), "an archived activity can't be published");
});

test("before the database step, archiving says it didn't work and deleting works as always", async () => {
  await world({ upTo: "0042_zzz" });
  actor = ID.T2;
  assert.match((await actions.setActivityArchived(ID.A1, true)).error!, /couldn't be archived/);
  await assert.rejects(actions.deleteDraft("activity", ID.A3), /redirect \/teacher\/activities/);
});

test("on a database in use the migration changes nothing that was there, runs twice, and can be undone", async () => {
  const d = await used();
  await d.exec(readMigration("0042_hubs_and_communities.sql"));
  const [was, rules] = [await everything(d), await constraints(d)];
  await d.exec(readMigration(MIGRATION));
  await d.exec(readMigration(MIGRATION));
  const now = await everything(d);
  assert.ok(now.rows.activities.length > 0 && now.rows.activities.every((a) => (a as { archived_at: unknown }).archived_at === null));
  assert.deepEqual(now.columns.length, was.columns.length + 1);
  assert.deepEqual({ ...now, columns: 0, rows: { ...now.rows, activities: 0 } }, { ...was, columns: 0, rows: { ...was.rows, activities: 0 } });
  await d.exec(ROLLBACK);
  assert.deepEqual([await everything(d), await constraints(d)], [was, rules]);
});

test("the delete button asks first, and is for drafts only", () => {
  const source = readFileSync("components/drafts/ActivityDraftButtons.tsx", "utf8");
  assert.match(source, /if \(item\.status !== "draft" \|\| item\.archived_at\) return null;/);
  assert.match(source, /showModal\(\)/);
  assert.match(source, /onClick=\{remove\}[\s\S]{0,40}Delete for good/);
  assert.equal(source.match(/\bremove\b/g)!.length, 2, "nothing but the confirm button deletes");
});
