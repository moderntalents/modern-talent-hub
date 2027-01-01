// Deleting an activity draft that students have used: it is gone for its coach, and no student's record is lost (the
// database marks it with archived_at). The app's real action runs against the real database rules.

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

const remove = (id: string) => actions.deleteDraft("activity", id).then((r) => r.error, (e: Error) => e.message);

test("deleting a used draft takes it away from its coach and students, and keeps every record", async () => {
  await world();
  actor = ID.T2;
  const records = () => Promise.all(["subscriptions", "payment_transactions", "progress_entries", "activity_materials"].map((t) => query(db, `select * from ${t} order by id`)));
  const before = await records();
  assert.equal(await remove(ID.A1), "redirect /teacher/activities");
  assert.equal(await archived(ID.A1), true);
  assert.equal((await as(db, { id: ID.S1 }, () => db.query("select 1 from activities where id = $1", [ID.A1]))).rows.length, 0, "hidden from its student");
  assert.deepEqual(await records(), before);
  assert.ok(await rejects(db, { id: ID.T2 }, `update activities set status = 'published' where id = '${ID.A1}'`), "it can't be published again");
});

test("only its own coach can delete it, and only while it is a draft", async () => {
  await db.exec(`update activities set archived_at = null where id = '${ID.A1}'`);
  for (const who of [ID.T4, ID.S1, null]) {
    actor = who;
    assert.match(await remove(ID.A1), /wasn't found|log in/);
  }
  actor = ID.T4;
  assert.match(await remove(ID.A2), /Only drafts/);
  assert.deepEqual([await archived(ID.A1), await archived(ID.A2)], [false, false]);
});

test("before the database step, a used draft says it didn't work and an unused one is deleted as always", async () => {
  await world({ upTo: "0042_zzz" });
  actor = ID.T2;
  assert.match(await remove(ID.A1), /couldn't be deleted/);
  assert.equal(await remove(ID.A3), "redirect /teacher/activities");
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

test("a coach's pages never show a deleted one", () => {
  const page = (path: string) => readFileSync(`app/teacher/activities/${path}`, "utf8");
  assert.match(page("page.tsx"), /filter\(\(a\) => !a\.archived_at\)/);
  assert.doesNotMatch(page("page.tsx"), /Archived|Bring back/);
  assert.match(page("[activityId]/page.tsx"), /if \(!activity \|\| activity\.archived_at\) notFound\(\);/);
  assert.match(page("[activityId]/edit/page.tsx"), /\.is\("archived_at", null\)/);
});
