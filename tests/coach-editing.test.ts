// Coaches editing their own lessons and activities after publishing. The app's real actions run against the real
// database rules: whatever they send is executed as the signed-in person.

import { test, before, beforeEach, describe, mock } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb } from "./helpers/db";
import { ID, seedWorld } from "./helpers/seed";
import { attemptOn } from "./helpers/payments";
import { checkActivityEdit, checkLessonEdit } from "../lib/listing-edit";

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const activityFields = {
  title: "Football club — Juniors",
  description: "Saturdays",
  level: "Beginner",
  ageRange: "6–12",
  location: "Nairobi",
  billing: "month",
  price: "3000",
};

describe("what a coach may type", () => {
  for (const price of ["", "0", "-5", "12.5", "abc", "1e3", "250001"]) {
    test(`price "${price}" is refused`, () => assert.ok(!checkActivityEdit(form({ ...activityFields, price })).ok));
  }
  for (const price of ["1", "2800", "250000"]) {
    test(`price "${price}" is accepted`, () => {
      const r = checkActivityEdit(form({ ...activityFields, price }));
      assert.ok(r.ok && r.values.price === Number(price));
    });
  }
  test("free means a price of 0, whatever was typed", () => {
    const r = checkActivityEdit(form({ ...activityFields, billing: "free" }));
    assert.ok(r.ok && r.values.price === 0);
  });
  test("a blank title or an unknown billing cycle is refused", () => {
    assert.ok(!checkActivityEdit(form({ ...activityFields, title: "  " })).ok);
    assert.ok(!checkActivityEdit(form({ ...activityFields, billing: "yearly" })).ok);
    assert.ok(!checkLessonEdit(form({ subjectId: ID.SUBJECT, title: " " })).ok);
  });
  test("only web addresses are accepted as a video link, and clearing it removes the video", () => {
    const lesson = { subjectId: ID.SUBJECT, title: "Fractions" };
    assert.ok(!checkLessonEdit(form({ ...lesson, videoUrl: "javascript:alert(1)" })).ok);
    const cleared = checkLessonEdit(form({ ...lesson, videoUrl: "" }));
    assert.ok(cleared.ok && cleared.values.video_url === null);
    const live = checkLessonEdit(form(lesson));
    assert.ok(live.ok && !("video_url" in live.values), "a live lesson's form has no video link, so it isn't touched");
  });
});

describe("saving", () => {
  const HIDDEN = "dddddddd-0000-4000-8000-0000000000aa";
  const OTHER_SUBJECT = "dddddddd-0000-4000-8000-0000000000bb";
  let db: PGlite;
  let attempt: ReturnType<typeof attemptOn>;
  let actor: string;
  let updateLesson: (id: string, f: FormData) => Promise<{ error?: string }>;
  let updateActivity: (id: string, f: FormData) => Promise<{ error?: string }>;

  // Just enough of the Supabase client for these two actions.
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: actor } } }) },
    from(table: string) {
      const where: [string, unknown][] = [];
      let values: Record<string, unknown> | null = null;
      let columns = "*";
      const run = async () => {
        const set = Object.entries(values ?? {});
        const params = [...set.map(([, v]) => v), ...where.map(([, v]) => v)];
        const cond = where.map(([c], i) => `${c} = $${set.length + i + 1}`).join(" and ");
        const sql = values
          ? `update ${table} set ${set.map(([c], i) => `${c} = $${i + 1}`)} where ${cond} returning ${columns}`
          : `select ${columns} from ${table} where ${cond}`;
        const r = await attempt({ id: actor }, sql, params);
        return { data: r.ok ? (r.rows as Record<string, unknown>[]) : null, error: r.ok ? null : { message: r.error } };
      };
      const one = async () => {
        const r = await run();
        return { data: r.data?.[0] ?? null, error: r.error };
      };
      const query = {
        select: (c: string) => ((columns = c), query),
        update: (v: Record<string, unknown>) => ((values = v), query),
        eq: (c: string, v: unknown) => (where.push([c, v]), query),
        single: one,
        maybeSingle: one,
        then: (ok: (r: Awaited<ReturnType<typeof run>>) => unknown, bad: (e: unknown) => unknown) => run().then(ok, bad),
      };
      return query;
    },
  };

  const row = async (table: string, id: string) =>
    (await db.query<Record<string, unknown>>(`select * from ${table} where id = $1`, [id])).rows[0];

  before(async () => {
    mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
    mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => client } });
    ({ updateLesson } = await import("../app/teacher/lessons/[lessonId]/actions"));
    ({ updateActivity } = await import("../app/teacher/activities/[activityId]/actions"));
  });

  beforeEach(async () => {
    mock.method(console, "error", () => {});
    db = await createTestDb();
    attempt = attemptOn(db);
    await seedWorld(db);
    await db.exec(`insert into subjects (id, name, active) values ('${HIDDEN}', 'Old subject', false), ('${OTHER_SUBJECT}', 'Science test', true)`);
    await db.exec(`update activities set price = 2000 where id = '${ID.A1}'`);
  });

  test("a coach changes a published lesson and it stays published", async () => {
    actor = ID.T1;
    const fields = { subjectId: OTHER_SUBJECT, title: "Fractions 2", description: "New", videoUrl: "https://youtu.be/dQw4w9WgXcQ" };
    assert.deepEqual(await updateLesson(ID.L1, form(fields)), {});
    const l = await row("lessons", ID.L1);
    assert.deepEqual(
      [l.title, l.description, l.video_url, l.subject_id, l.status, l.teacher_id],
      ["Fractions 2", "New", fields.videoUrl, OTHER_SUBJECT, "published", ID.T1],
    );
  });

  test("a hidden subject can be kept but not chosen", async () => {
    actor = ID.T1;
    assert.ok((await updateLesson(ID.L1, form({ subjectId: HIDDEN, title: "X" }))).error);
    await db.query("update lessons set subject_id = $1 where id = $2", [HIDDEN, ID.L1]);
    assert.deepEqual(await updateLesson(ID.L1, form({ subjectId: HIDDEN, title: "Renamed" })), {});
    assert.equal((await row("lessons", ID.L1)).title, "Renamed");
  });

  test("a coach can see a hidden subject, so the edit form can keep it selected", async () => {
    const r = await attempt({ id: ID.T1 }, "select id from subjects where id = $1", [HIDDEN]);
    assert.ok(r.ok && r.rows.length === 1);
  });

  test("a coach changes a published activity's price; enrolments and earlier payments don't change", async () => {
    const sub = (await db.query<{ id: string }>("select id from subscriptions where student_id = $1", [ID.S5])).rows[0].id;
    await db.query("insert into payment_transactions (subscription_id, student_id, teacher_id, amount, phone) values ($1, $2, $3, 2000, '254700000000')", [sub, ID.S5, ID.T2]);
    const others = async () => [
      (await db.query("select * from subscriptions order by id")).rows,
      (await db.query("select * from payment_transactions order by id")).rows,
    ];
    const beforeEdit = await others();

    actor = ID.T2;
    assert.deepEqual(await updateActivity(ID.A1, form(activityFields)), {});
    const a = await row("activities", ID.A1);
    assert.deepEqual(
      [a.title, Number(a.price), a.billing, a.level, a.status, a.teacher_id, a.category, a.activity_type],
      [activityFields.title, 3000, "month", "Beginner", "published", ID.T2, "sports", "football"],
    );
    assert.deepEqual(await others(), beforeEdit);
  });

  test("extra fields sent by a tampered form are ignored", async () => {
    actor = ID.T2;
    await updateActivity(ID.A3, form({ ...activityFields, status: "published", teacher_id: ID.T1 }));
    const a = await row("activities", ID.A3);
    assert.deepEqual([a.status, a.teacher_id], ["draft", ID.T2]);
  });

  test("another coach, a student and a signed-out visitor can't edit", async () => {
    const lesson = await row("lessons", ID.L1);
    const activity = await row("activities", ID.A1);
    for (const who of [ID.T4, ID.S1]) {
      actor = who;
      await assert.rejects(updateLesson(ID.L1, form({ subjectId: ID.SUBJECT, title: "Hacked" })), /Not found/);
      await assert.rejects(updateActivity(ID.A1, form(activityFields)), /Not found/);
    }
    assert.ok(!(await attempt("anon", "update activities set price = 1 where id = $1 returning id", [ID.A1])).ok || Number((await row("activities", ID.A1)).price) === 2000);
    assert.deepEqual([await row("lessons", ID.L1), await row("activities", ID.A1)], [lesson, activity]);
  });

  test("a coach who isn't approved can't edit, and gets a plain message", async () => {
    actor = ID.T3;
    const r = await updateLesson(ID.L3, form({ subjectId: ID.SUBJECT, title: "Changed" }));
    assert.match(r.error ?? "", /couldn't be saved/);
    assert.equal((await row("lessons", ID.L3)).title, "Algebra");
  });
});
