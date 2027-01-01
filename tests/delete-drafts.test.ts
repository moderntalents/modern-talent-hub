// Deleting a draft. The app's real action runs against the real database rules, as the signed-in person.

import { test, before, beforeEach, describe, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb } from "./helpers/db";
import { fakeAdmin, fakeUserClient } from "./helpers/fake-admin";
import { ID, seedWorld } from "./helpers/seed";

type Kind = "lesson" | "activity";

describe("deleting a draft", () => {
  let db: PGlite;
  let actor: string | null;
  let removed: string[];
  let storageError: { message: string } | null;
  let brokenTable: string | null;
  let deleteDraft: (kind: Kind, id: string) => Promise<{ error: string }>;

  const admin = () => ({
    from: (table: string) => fakeAdmin(db).from((table === brokenTable ? "no_such_table" : table) as "lessons"),
    storage: {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => {
          removed.push(...paths.map((p) => `${bucket}/${p}`));
          return { error: storageError };
        },
      }),
    },
  });
  /** Where the action sent the coach, or the message it gave. */
  const run = async (kind: Kind, id: string) => {
    try {
      return (await deleteDraft(kind, id)).error;
    } catch (err) {
      return (err as Error).message;
    }
  };
  const exists = async (table: string, id: string) =>
    (await db.query(`select 1 from ${table} where id = $1`, [id])).rows.length === 1;
  const count = async (table: string) =>
    Number((await db.query<{ n: string }>(`select count(*) as n from ${table}`)).rows[0].n);

  before(async () => {
    mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
    mock.module("next/navigation", {
      namedExports: {
        RedirectType: { replace: "replace" },
        redirect: (to: string) => {
          throw new Error(`redirect ${to}`);
        },
      },
    });
    mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fakeUserClient(db, actor) } });
    mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: admin } });
    ({ deleteDraft } = await import("../app/teacher/draft-actions"));
  });

  beforeEach(async () => {
    mock.method(console, "error", () => {});
    db = await createTestDb();
    await seedWorld(db);
    removed = [];
    storageError = null;
    brokenTable = null;
  });

  test("a coach deletes their own drafts, with their files, and nothing else", async () => {
    await db.exec(`
      insert into lesson_materials (lesson_id, file_name, storage_path) values
        ('${ID.L2}', 'a.mp4', '${ID.L2}/a.mp4'), ('${ID.L1}', 'b.mp4', '${ID.L1}/b.mp4');
      insert into assignments (lesson_id, title) values ('${ID.L2}', 'Homework');
      insert into activity_materials (activity_id, file_name, storage_path) values ('${ID.A3}', 'c.pdf', '${ID.A3}/c.pdf');`);
    actor = ID.T1;
    assert.equal(await run("lesson", ID.L2), "redirect /teacher/lessons");
    actor = ID.T2;
    assert.equal(await run("activity", ID.A3), "redirect /teacher/activities");
    assert.deepEqual([await exists("lessons", ID.L2), await exists("activities", ID.A3)], [false, false]);
    assert.deepEqual(removed, [`lesson-materials/${ID.L2}/a.mp4`, `activity-materials/${ID.A3}/c.pdf`]);
    assert.deepEqual([await count("lessons"), await count("activities"), await count("subscriptions"), await count("lesson_materials")], [3, 2, 2, 1]);
  });

  test("published work can't be deleted", async () => {
    actor = ID.T1;
    assert.match(await run("lesson", ID.L1), /Only drafts/);
    actor = ID.T4;
    assert.match(await run("activity", ID.A2), /Only drafts/);
    assert.ok((await exists("lessons", ID.L1)) && (await exists("activities", ID.A2)));
  });

  test("another coach, a student and a signed-out visitor can't delete", async () => {
    for (const who of [ID.T4, ID.S1, null]) {
      actor = who;
      assert.match(await run("lesson", ID.L2), /wasn't found|log in/);
      assert.match(await run("activity", ID.A3), /wasn't found|log in/);
    }
    assert.ok((await exists("lessons", ID.L2)) && (await exists("activities", ID.A3)));
  });

  test("an unpublished activity with enrolments of any status is gone for its coach, and every enrolment is kept", async () => {
    await db.exec(`update activities set status = 'draft' where id = '${ID.A1}'`);
    actor = ID.T2;
    for (const status of ["active", "pending_payment"]) {
      await db.exec(`update activities set archived_at = null where id = '${ID.A1}'`);
      assert.equal(await run("activity", ID.A1), "redirect /teacher/activities");
      assert.equal(await count("activities where archived_at is not null"), 1);
      await db.exec(`delete from subscriptions where activity_id = '${ID.A1}' and status = '${status}' and '${status}' = 'active'`);
    }
    assert.ok(await exists("activities", ID.A1));
    assert.equal(await count("subscriptions"), 1);
  });

  const used: [string, Kind, string, string][] = [
    ["an enrolment", "lesson", ID.L2, `insert into subscriptions (student_id, lesson_id, teacher_id, status) values ('${ID.S1}', '${ID.L2}', '${ID.T1}', 'active')`],
    ["handed-in homework", "lesson", ID.L2, `with a as (insert into assignments (lesson_id, title) values ('${ID.L2}', 'Homework') returning id)
      insert into assignment_submissions (assignment_id, student_id, storage_path, file_name) select id, '${ID.S1}', 'x', 'x.pdf' from a`],
    ["a progress note", "activity", ID.A3, `insert into progress_entries (student_id, activity_id, teacher_id, activity_title, entry_date, note)
      values ('${ID.S1}', '${ID.A3}', '${ID.T2}', 'Skating', '2026-12-01', 'Good')`],
  ];
  for (const [what, kind, id, sql] of used) {
    test(`a draft with ${what} stays`, async () => {
      // As the database owner, without the rules on who may add these: only the deleting is tested here.
      await db.exec(`set session_replication_role = replica; ${sql}; set session_replication_role = origin;`);
      actor = kind === "lesson" ? ID.T1 : ID.T2;
      assert.match(await run(kind, id), kind === "lesson" ? /Students have used/ : /redirect \/teacher\/activities/);
      assert.ok(await exists(kind === "lesson" ? "lessons" : "activities", id));
      assert.deepEqual(removed, []);
    });
  }

  test("if a check fails, nothing is deleted", async () => {
    actor = ID.T1;
    for (const table of ["subscriptions", "live_sessions", "assignments", "lesson_materials"]) {
      brokenTable = table;
      assert.match(await run("lesson", ID.L2), /couldn't be deleted/);
    }
    assert.ok(await exists("lessons", ID.L2));
  });

  test("a file that can't be removed doesn't bring the draft back", async () => {
    await db.exec(`insert into lesson_materials (lesson_id, file_name, storage_path) values ('${ID.L2}', 'a.mp4', '${ID.L2}/a.mp4')`);
    storageError = { message: "storage is down" };
    actor = ID.T1;
    assert.equal(await run("lesson", ID.L2), "redirect /teacher/lessons");
    assert.equal(await exists("lessons", ID.L2), false);
  });
});

test("the button shows for drafts only, and asks first", () => {
  const button = readFileSync("components/drafts/DeleteDraftButton.tsx", "utf8");
  assert.match(button, /if \(item\.status !== "draft"\) return null;/);
  assert.ok(button.indexOf("window.confirm") < button.indexOf("await deleteDraft("));
});
