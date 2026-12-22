// Martial Arts disciplines (Karate, Kenpo, Taekwondo...): each is its own choice for coaches and its own
// filter for students, searching the category's name finds all of its coaches, joining works the same for
// every discipline, and existing Karate activities are left exactly as they were.

import { test, before, describe, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb } from "./helpers/db";
import { ID, seedWorld } from "./helpers/seed";
import { fakeAdmin, fakeUserClient, makeFakeAdmin, type FakeAdmin } from "./helpers/fake-admin";
import { ACTIVITY_CATEGORIES } from "../lib/constants";
import {
  activityLabel,
  categoryOfActivity,
  checkActivityChoice,
  findActivity,
  listActivityChoices,
  searchedCategory,
  type DirectoryScope,
} from "../lib/directory/rules";
import * as directory from "../lib/directory/service";

const DISCIPLINES = ["Karate", "Kenpo", "Taekwondo", "Judo", "Kung Fu", "Kickboxing", "Other Martial Arts"];
const KARATE = "eeeeeeee-7777-4000-8000-000000000001";
const PRICED_KENPO = "eeeeeeee-7777-4000-8000-000000000002";
const FREE_KENPO = "eeeeeeee-7777-4000-8000-000000000003";
const cid = (n: number) => `aaaaaaaa-7777-4000-8000-${String(n).padStart(12, "0")}`;

let db: PGlite;
let fake: FakeAdmin;
let actor: string;
let karateBefore: unknown;

const coach = (id: string, name: string) =>
  `insert into auth.users (id, email, raw_user_meta_data) values ('${id}', '${id}@test.invalid', '{"role":"teacher","full_name":"${name}"}');
   update teacher_profiles set approved = true where profile_id = '${id}';
   insert into age_records (profile_id, date_of_birth, consent_status) values ('${id}', '1980-01-01', 'not_required');`;
const karateRow = async () => (await db.query("select * from activities where id = $1", [KARATE])).rows[0];

before(async () => {
  db = await createTestDb();
  await seedWorld(db);
  fake = makeFakeAdmin(db);
  let sql = "";
  // One coach per discipline: "Coach 0 Karate" ... (Karate and Kenpo have fixed activities below).
  DISCIPLINES.forEach((d, i) => {
    sql += coach(cid(i), `Coach ${i}`);
    if (i > 1) sql += `insert into activities (teacher_id, category, activity_type, title, status) values ('${cid(i)}', 'martial', '${d}', 'Class ${i}', 'published');`;
  });
  sql += `
    insert into activities (id, teacher_id, category, activity_type, title, status, price, billing) values
      ('${KARATE}', '${cid(0)}', 'martial', 'Karate', 'KKF requirements', 'published', 0, 'free'),
      ('${PRICED_KENPO}', '${cid(1)}', 'martial', 'Kenpo', 'White belt', 'published', 500, 'one-time'),
      ('${FREE_KENPO}', '${cid(1)}', 'martial', 'Kenpo', 'Open day', 'published', 0, 'free');
    ${coach(cid(20), "Specialty Person")}
    update teacher_profiles set specialty = 'Martial arts fitness' where profile_id = '${cid(20)}';
    insert into lessons (subject_id, teacher_id, title, status) values ('${ID.SUBJECT}', '${cid(20)}', 'Counting', 'published');
  `;
  await db.exec(sql);
  karateBefore = await karateRow();

  mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
  mock.module("next/navigation", { namedExports: { redirect: () => {}, notFound: () => {} } });
  mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fakeUserClient(db, actor) } });
  mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => fakeAdmin(db) } });
});

const names = async (scope: DirectoryScope, query?: string) => {
  const page = await directory.listDirectory(fake.admin, ID.S1, { scope, query, pageSize: 50 });
  assert.ok(page.ok);
  return page.teachers.map((t) => t.name);
};
const EVERY_MARTIAL_COACH = DISCIPLINES.map((_, i) => `Coach ${i}`);

describe("the catalog", () => {
  test("Martial Arts lists every discipline, Kenpo separately from Karate, and keeps Kickboxing", () => {
    assert.deepEqual(listActivityChoices("martial").map((a) => a.name), DISCIPLINES);
    assert.notEqual(findActivity("kenpo")?.id, findActivity("karate")?.id);
  });
  test("ids and names are unique across all categories", () => {
    const keys = listActivityChoices().flatMap((a) => [...new Set([a.id.toLowerCase(), a.name.toLowerCase()])]);
    assert.equal(new Set(keys).size, keys.length);
    const categories = ACTIVITY_CATEGORIES.flatMap((c) => [c.id, c.name.toLowerCase()]);
    assert.ok(!keys.some((k) => categories.includes(k)), "an activity must not hide a category's own link");
  });
  test("labels and categories", () => {
    assert.equal(activityLabel("martial", "Kenpo"), "Martial Arts · Kenpo");
    assert.equal(activityLabel("martial", "karate"), "Martial Arts · Karate", "older rows hold the id");
    assert.equal(activityLabel("sports", "Chess Club"), "Sports · Chess Club", "not in the catalog: shown as stored");
    assert.equal(categoryOfActivity("kenpo")?.id, "martial");
    assert.equal(categoryOfActivity("nope"), null);
  });
});

describe("finding coaches", () => {
  for (const [i, d] of DISCIPLINES.entries()) {
    test(`the ${d} filter lists only its own coach, and searching "${d}" finds them`, async () => {
      assert.deepEqual(await names({ offer: "activities", activityId: findActivity(d)!.id }), [`Coach ${i}`]);
      assert.ok((await names({}, d)).includes(`Coach ${i}`));
    });
  }
  test("the Martial Arts category lists every discipline's coach and nobody else", async () => {
    assert.deepEqual(await names({ offer: "activities", categoryId: "martial" }), EVERY_MARTIAL_COACH);
  });
  test("searching the category's name finds all its coaches, plus people the words match anyway", async () => {
    for (const q of ["martial arts", "Martial Art", " MARTIAL "]) {
      assert.deepEqual(await names({}, q), [...EVERY_MARTIAL_COACH, "Specialty Person"], q);
    }
    assert.deepEqual(await names({ offer: "activities" }, "martial arts"), EVERY_MARTIAL_COACH, "Specialty Person has no activity");
  });
  test("a category search stays inside the page's own filter", async () => {
    assert.deepEqual(await names({ offer: "activities", activityId: "kenpo" }, "martial arts"), ["Coach 1"]);
    assert.deepEqual(await names({ offer: "activities", activityId: "football" }, "martial arts"), []);
    assert.deepEqual(await names({ offer: "subjects", subjectId: ID.SUBJECT }, "martial arts"), ["Specialty Person"]);
  });
  test("only a whole category name counts as one", () => {
    assert.equal(searchedCategory("sport")?.id, "sports");
    assert.equal(searchedCategory("performing arts")?.id, "performing");
    for (const q of ["karate", "kenpo", "arts", "martial eagles", "mart", "creative arts", "", null]) assert.equal(searchedCategory(q), null, String(q));
  });
  test("Show more pages through a category search: each person once, none missed", async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await directory.listDirectory(fake.admin, ID.S1, { query: "martial arts", pageSize: 3, cursor });
      assert.ok(page.ok);
      assert.ok(page.teachers.length <= 3);
      seen.push(...page.teachers.map((t) => t.name));
      cursor = page.nextCursor;
    } while (cursor && seen.length < 30);
    assert.deepEqual(seen, [...EVERY_MARTIAL_COACH, "Specialty Person"]);
  });
  test("a student whose account setup isn't complete finds nobody", async () => {
    const page = await directory.listDirectory(fake.admin, ID.S3, { query: "martial arts" });
    assert.ok(page.ok && page.teachers.length === 0);
  });
});

describe("coaches creating activities", () => {
  test("the choice must belong to its category", () => {
    assert.deepEqual(checkActivityChoice("martial", " kenpo "), { category: "martial", activityType: "Kenpo" });
    for (const [c, a] of [["sports", "Kenpo"], ["martial", "Football"], ["martial", ""], ["martial", "Capoeira"], [null, "Kenpo"], ["nope", "Kenpo"], ["martial", null]]) {
      assert.equal(checkActivityChoice(c, a), null, `${c} / ${a}`);
    }
  });
  test("a coach creates a Kenpo draft; a mismatched choice creates nothing", async () => {
    const { createActivity } = await import("../app/teacher/activities/new/actions");
    actor = cid(1);
    const form = (activityType: string) => {
      const f = new FormData();
      for (const [k, v] of Object.entries({ category: "martial", activityType, title: "New Kenpo class", billing: "month", price: "1500" })) f.set(k, v);
      return f;
    };
    const count = async () => (await db.query("select 1 from activities where title = 'New Kenpo class'")).rows.length;
    assert.ok((await createActivity(form("Football"))).error);
    assert.equal(await count(), 0);
    const made = await createActivity(form("Kenpo"));
    assert.equal(made.error, undefined);
    const row = (await db.query<Record<string, unknown>>("select * from activities where id = $1", [made.activityId])).rows[0];
    assert.deepEqual([row.category, row.activity_type, row.status, row.teacher_id], ["martial", "Kenpo", "draft", cid(1)]);
  });
  test("the form starts the activity list afresh for each category", () => {
    assert.match(readFileSync("app/teacher/activities/new/NewActivityForm.tsx", "utf8"), /<Select key=\{categoryId\} name="activityType"[^>]*required/);
  });
});

describe("joining and existing records", () => {
  test("a student joins a free Kenpo activity, but not a priced one for free", async () => {
    const { enrolFree } = await import("../app/student/marketplace/[activityId]/actions");
    actor = ID.S1;
    const status = async (id: string) =>
      (await db.query<{ status: string }>("select status from subscriptions where student_id = $1 and activity_id = $2", [ID.S1, id])).rows.map((r) => r.status);
    assert.deepEqual(await enrolFree(FREE_KENPO), {});
    assert.deepEqual(await status(FREE_KENPO), ["active"]);
    assert.ok((await enrolFree(PRICED_KENPO)).error);
    assert.deepEqual(await status(PRICED_KENPO), []);
  });
  test("the Karate activity is exactly as it was after all of the above", async () => {
    assert.deepEqual(await karateRow(), karateBefore);
  });
});
