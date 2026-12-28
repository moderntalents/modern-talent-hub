// The "Active enrolments" list on the student dashboard: every card has its real title and opens its own page, even
// when the student's own login can no longer read the lesson. Runs against the real database rules.

import { before, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb } from "./helpers/db";
import { fakeAdmin, fakeUserClient } from "./helpers/fake-admin";
import { ID, seedWorld } from "./helpers/seed";

const PAID = "eeeeeeee-0000-4000-8000-0000000000aa";
let db: PGlite;
let list: (student: string) => Promise<{ title: string; href: string | null; note: string | null }[]>;

before(async () => {
  mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => fakeAdmin(db) } });
  const { getActiveEnrolments } = await import("../lib/active-enrolments");
  list = async (student) =>
    (await getActiveEnrolments(fakeUserClient(db, student) as never, student)).map(({ title, href, note }) => ({ title, href, note }));
  db = await createTestDb();
  await seedWorld(db);
  await db.exec(`insert into lessons (id, subject_id, teacher_id, title, status, price, billing)
    values ('${PAID}', '${ID.SUBJECT}', '${ID.T1}', 'Paid lesson', 'published', 500, 'month')`);
});

/** S7's enrolment in the paid lesson, as if already paid for, ending this long from now. */
beforeEach(async () => {
  await db.exec(`
    set session_replication_role = replica;
    delete from subscriptions where student_id = '${ID.S7}';
    insert into subscriptions (student_id, lesson_id, teacher_id, status, current_period_end)
      values ('${ID.S7}', '${PAID}', '${ID.T1}', 'active', now() + interval '10 days');
    reset session_replication_role;
    update lessons set status = 'published' where id = '${PAID}';
    update activities set status = 'published' where id = '${ID.A1}';`);
});

describe("active enrolments", () => {
  test("a paid lesson opens its own page", async () => {
    assert.deepEqual(await list(ID.S7), [{ title: "Paid lesson", href: `/student/lessons/${PAID}`, note: null }]);
  });

  test("when the paid time has ended it keeps its title, says so, and still opens (the page offers to pay again)", async () => {
    await db.query("update subscriptions set current_period_end = now() - interval '1 day' where lesson_id = $1", [PAID]);
    const [card] = await list(ID.S7);
    assert.equal(card.title, "Paid lesson");
    assert.equal(card.href, `/student/lessons/${PAID}`);
    assert.match(card.note!, /ended/);
  });

  test("a lesson or activity its coach took down says so instead of opening a missing page", async () => {
    await db.query("update lessons set status = 'draft' where id = $1", [PAID]);
    await db.query("update activities set status = 'draft' where id = $1", [ID.A1]);
    for (const [student, title] of [[ID.S7, "Paid lesson"], [ID.S1, "Football club"]]) {
      const [card] = await list(student);
      assert.deepEqual([card.title, card.href], [title, null]);
      assert.match(card.note!, /Not available/);
    }
  });

  test("an activity opens its own page; unpaid enrolments and other students' are not listed", async () => {
    assert.deepEqual(await list(ID.S1), [{ title: "Football club", href: `/student/marketplace/${ID.A1}`, note: null }]);
    assert.deepEqual(await list(ID.S5), []);
    assert.deepEqual(await list(ID.S2), []);
  });

  test("the dashboard makes each card a link", () => {
    assert.match(readFileSync("app/student/page.tsx", "utf8"), /<Link key=\{e\.id\} href=\{e\.href\}>/);
  });
});
