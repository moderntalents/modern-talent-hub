// A coach sees who is enrolled in their activity, and a student whose paid time has ended can join again.

import { before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb } from "./helpers/db";
import { fakeAdmin, fakeUserClient } from "./helpers/fake-admin";
import { ID, seedWorld } from "./helpers/seed";

let db: PGlite;
let actor: string = ID.S7;
let getActivityStudents: typeof import("../lib/activities/students").getActivityStudents;
let enrolFree: (id: string) => Promise<{ error?: string }>;

before(async () => {
  mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
  mock.module("next/navigation", { namedExports: { redirect: () => {}, notFound: () => {} } });
  mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fakeUserClient(db, actor) } });
  mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => fakeAdmin(db) } });
  ({ getActivityStudents } = await import("../lib/activities/students"));
  ({ enrolFree } = await import("../app/student/marketplace/[activityId]/actions"));
  db = await createTestDb();
  await seedWorld(db);
  await db.exec(`set session_replication_role = replica;
    insert into subscriptions (student_id, activity_id, teacher_id, status, current_period_end) values
      ('${ID.S7}', '${ID.A1}', '${ID.T2}', 'active', now() - interval '1 day'), ('${ID.S7}', '${ID.A2}', '${ID.T4}', 'active', now() - interval '1 day');
    reset session_replication_role;`);
});
const list = (who: string, activity: string, coach = who) => getActivityStudents(fakeUserClient(db, who) as never, activity, coach);

test("the coach sees each enrolled student by name, and whose paid time has ended; not someone who never paid", async () => {
  assert.deepEqual(await list(ID.T2, ID.A1), [
    { id: ID.S1, name: "Student One", current: true },
    { id: ID.S7, name: "Student Seven", current: false },
  ]);
  assert.deepEqual(await list(ID.T2, ID.A3), []);
});

test("nobody else can use it to learn who is enrolled", async () => {
  for (const who of [ID.T4, ID.S2]) assert.deepEqual(await list(who, ID.A1, ID.T2), []);
});

test("joining a free activity again after the time ended has no end, and stays one enrolment", async () => {
  assert.deepEqual(await enrolFree(ID.A2), {});
  const { rows } = await db.query("select status, current_period_end from subscriptions where student_id = $1 and activity_id = $2", [ID.S7, ID.A2]);
  assert.deepEqual(rows, [{ status: "active", current_period_end: null }]);
});

test("the activity's page and card use the payment code's own rule for when a student may pay again", () => {
  const page = readFileSync("app/student/marketplace/[activityId]/page.tsx", "utf8");
  assert.match(page, /\.select\("id, status, current_period_end"\)/);
  assert.match(page, /const current = isCurrent\(subscription\);/);
  assert.match(page, /alreadySubscribed=\{current\}/);
  assert.match(page, /subscription && !current\s+\? await supabase\s+\.from\("payment_transactions"\)/);
  assert.match(readFileSync("app/student/teachers/[teacherId]/page.tsx", "utf8"), /filter\(isCurrent\)/);
  assert.match(readFileSync("app/api/mpesa/stkpush/route.ts", "utf8"), /if \(isCurrent\(subscription\)\)/);
});
