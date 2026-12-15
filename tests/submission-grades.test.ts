// Assignment marks (migration 0030): a student can hand work in and replace it, but can never set or change
// the grade, the feedback or the "marked on" date — not even by calling the database directly with their own
// login. The lesson's teacher can still mark work, and nobody else can.

import { test, before, beforeEach, describe, mock } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, readMigration, type Actor } from "./helpers/db";
import { ID, seedWorld } from "./helpers/seed";
import { attemptOn, nothing, raised } from "./helpers/payments";

const MIGRATION = "0030_guard_submission_grades.sql";
const HOMEWORK = "99999999-0000-4000-8000-000000000001"; // on T1's published lesson
const OTHER = "99999999-0000-4000-8000-000000000002"; // on T1's draft lesson
const MARKING = /only the teacher of this lesson/i;
const MOVING = /cannot be moved/i;

const student: Actor = { id: ID.S1 };
const classmate: Actor = { id: ID.S7 };
const teacher: Actor = { id: ID.T1 };
const otherTeacher: Actor = { id: ID.T2 };

let db: PGlite;
let attempt: ReturnType<typeof attemptOn>;

async function seedAssignments(target: PGlite) {
  await seedWorld(target);
  await target.query("insert into assignments (id, lesson_id, title) values ($1, $2, 'Worksheet'), ($3, $4, 'Later')", [
    HOMEWORK, ID.L1, OTHER, ID.L2,
  ]);
}

const HAND_IN = "insert into assignment_submissions (assignment_id, student_id, storage_path, file_name) values ($1, $2, 'p', 'work.pdf') returning id";
const row = async () =>
  (await db.query<{ student_id: string; assignment_id: string; file_name: string; grade: string | null; feedback: string | null; graded_at: unknown }>(
    "select student_id, assignment_id, file_name, grade::text as grade, feedback, graded_at from assignment_submissions",
  )).rows[0];

before(async () => {
  db = await createTestDb();
  attempt = attemptOn(db);
  await seedAssignments(db);
});

beforeEach(async () => {
  await db.exec("delete from assignment_submissions");
});

async function handIn() {
  const r = await attempt(student, HAND_IN, [HOMEWORK, ID.S1]);
  assert.ok(r.ok, r.ok ? "" : r.error);
}
async function markByTeacher() {
  const r = await attempt(teacher, "update assignment_submissions set grade = 62, feedback = 'Good', graded_at = now() returning id");
  assert.ok(r.ok && r.rows.length === 1);
}

test("the problem is real: without 0030 a student can hand in work already marked 100, and 0030 closes it", async () => {
  const old = await createTestDb({ include: (f) => f !== MIGRATION });
  await seedAssignments(old);
  const tryOld = attemptOn(old);
  const forge = "insert into assignment_submissions (assignment_id, student_id, storage_path, file_name, grade, graded_at) values ($1, $2, 'p', 'f', 100, now()) returning id";
  assert.ok((await tryOld(student, forge, [HOMEWORK, ID.S1])).ok);

  // Applying it to that same database, twice, changes no data and stops the next one.
  const before = (await old.query("select * from assignment_submissions")).rows;
  await old.exec(readMigration(MIGRATION));
  await old.exec(readMigration(MIGRATION));
  assert.deepEqual((await old.query("select * from assignment_submissions")).rows, before);
  assert.ok(raised(await tryOld(classmate, forge, [HOMEWORK, ID.S7]), MARKING));
});

describe("a student can't hand in work that is already marked", () => {
  for (const [column, value] of [["grade", "100"], ["grade", "0"], ["feedback", "'Excellent'"], ["graded_at", "now()"]]) {
    test(`${column} = ${value}`, async () => {
      const sql = `insert into assignment_submissions (assignment_id, student_id, storage_path, file_name, ${column}) values ($1, $2, 'p', 'f', ${value})`;
      assert.ok(raised(await attempt(student, sql, [HOMEWORK, ID.S1]), MARKING));
      // The same thing as a "hand in again" request (insert … on conflict), with and without an existing row.
      const upsert = `${sql} on conflict (assignment_id, student_id) do update set ${column} = excluded.${column}`;
      assert.ok(raised(await attempt(student, upsert, [HOMEWORK, ID.S1]), MARKING));
      await handIn();
      assert.ok(raised(await attempt(student, upsert, [HOMEWORK, ID.S1]), MARKING));
      const now = await row();
      assert.deepEqual([now.grade, now.feedback, now.graded_at], [null, null, null]);
    });
  }
});

describe("a student can't mark work they have handed in", () => {
  for (const set of ["grade = 100", "feedback = 'Excellent'", "graded_at = now()", "grade = 100, feedback = 'x', graded_at = now()", "grade = 'NaN'"]) {
    test(set, async () => {
      await handIn();
      assert.ok(!(await attempt(student, `update assignment_submissions set ${set}`)).ok);
      const now = await row();
      assert.deepEqual([now.grade, now.feedback, now.graded_at], [null, null, null]);
    });
  }

  test("an upsert that carries a blank mark but writes a real one is refused", async () => {
    await handIn();
    const r = await attempt(
      student,
      `${HAND_IN.replace(" returning id", "")} on conflict (assignment_id, student_id) do update set grade = 100, graded_at = now()`,
      [HOMEWORK, ID.S1],
    );
    assert.ok(!r.ok);
    assert.equal((await row()).grade, null);
  });
});

describe("once the teacher has marked it", () => {
  beforeEach(async () => {
    await handIn();
    await markByTeacher();
  });

  test("the student sees the mark", async () => {
    const r = await attempt(student, "select grade::text as grade, feedback from assignment_submissions");
    assert.ok(r.ok);
    assert.deepEqual(r.rows, [{ grade: "62", feedback: "Good" }]);
  });

  test("the student can't raise it, clear it, replace the work, delete it or hand in again", async () => {
    for (const sql of [
      "update assignment_submissions set grade = 100 returning id",
      "update assignment_submissions set grade = null returning id",
      "update assignment_submissions set feedback = 'x' returning id",
      "update assignment_submissions set file_name = 'new.pdf' returning id",
      "delete from assignment_submissions returning id",
    ]) {
      assert.ok(nothing(await attempt(student, sql)), sql);
    }
    const again = `${HAND_IN.replace(" returning id", "")} on conflict (assignment_id, student_id) do update set file_name = 'new.pdf'`;
    assert.ok(!(await attempt(student, again, [HOMEWORK, ID.S1])).ok);
    const now = await row();
    assert.deepEqual([now.grade, now.feedback, now.file_name], ["62", "Good", "work.pdf"]);
  });

  test("the teacher can correct the mark, but can't move it to another student or assignment", async () => {
    assert.ok((await attempt(teacher, "update assignment_submissions set grade = 70, feedback = null, graded_at = now()")).ok);
    assert.ok(raised(await attempt(teacher, "update assignment_submissions set student_id = $1", [ID.S7]), MOVING));
    assert.ok(raised(await attempt(teacher, "update assignment_submissions set assignment_id = $1", [OTHER]), MOVING));
    const now = await row();
    assert.deepEqual([now.grade, now.student_id, now.assignment_id], ["70", ID.S1, HOMEWORK]);
  });
});

describe("what still works, and what nobody else can do", () => {
  test("a student can hand in and replace unmarked work", async () => {
    await handIn();
    assert.ok((await attempt(student, "update assignment_submissions set file_name = 'better.pdf', submitted_at = now()")).ok);
    assert.equal((await row()).file_name, "better.pdf");
  });

  test("a student can't move their unmarked work, or hand in for someone else", async () => {
    await handIn();
    assert.ok(raised(await attempt(student, "update assignment_submissions set assignment_id = $1", [OTHER]), MOVING));
    assert.ok(!(await attempt(student, HAND_IN, [HOMEWORK, ID.S7])).ok);
  });

  test("another teacher, another student, an administrator and a visitor can't mark it", async () => {
    await handIn();
    for (const who of [otherTeacher, classmate, { id: ID.ADMIN }, "anon"] as Actor[]) {
      assert.ok(nothing(await attempt(who, "update assignment_submissions set grade = 1 returning id")));
    }
    assert.equal((await row()).grade, null);
  });

  test("a teacher who hands in work on their own lesson can't mark themselves", async () => {
    assert.ok((await attempt(teacher, HAND_IN, [HOMEWORK, ID.T1])).ok);
    assert.ok(raised(await attempt(teacher, "update assignment_submissions set grade = 100"), MARKING));
  });

  test("the server is unaffected", async () => {
    await handIn();
    assert.ok((await attempt("service", "update assignment_submissions set grade = 5, graded_at = now()")).ok);
    assert.equal((await row()).grade, "5");
  });

  test("the guard can't be called directly", async () => {
    assert.ok(!(await attempt(student, "select guard_submission_grades()")).ok);
  });
});

// The app's own actions, run against the real rules: whatever they send is executed as the signed-in person.
describe("the app's own hand-in and marking", () => {
  let actor: { id: string };
  let sent: Record<string, unknown>;

  // Just enough of the Supabase client for these two actions.
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: actor.id } } }) },
    from(table: string) {
      const run = async (sql: string, params: unknown[]) => {
        const r = await attempt(actor, sql, params);
        return { data: r.ok ? r.rows : null, error: r.ok ? null : { message: r.error } };
      };
      return {
        select: (columns: string) => ({
          eq: (column: string, value: string) => ({
            single: async () => {
              const r = await run(`select ${columns} from ${table} where ${column} = $1`, [value]);
              return { data: r.data?.[0] ?? null, error: r.error };
            },
          }),
        }),
        upsert: (values: Record<string, unknown>, { onConflict }: { onConflict: string }) => {
          sent = values;
          const c = Object.keys(values);
          return run(
            `insert into ${table} (${c}) values (${c.map((_, i) => `$${i + 1}`)}) on conflict (${onConflict}) do update set ${c.map((k) => `${k} = excluded.${k}`)}`,
            Object.values(values),
          );
        },
        update: (values: Record<string, unknown>) => ({
          eq: (column: string, value: string) => {
            const c = Object.keys(values);
            return run(`update ${table} set ${c.map((k, i) => `${k} = $${i + 1}`)} where ${column} = $${c.length + 1}`, [...Object.values(values), value]);
          },
        }),
      };
    },
  };

  let submitAssignment: (p: { assignmentId: string; lessonId: string; storagePath: string; fileName: string }) => Promise<void>;
  let gradeSubmission: (p: { lessonId: string; submissionId: string; grade: number; feedback: string }) => Promise<void>;

  before(async () => {
    mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
    mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => client } });
    mock.module("@/lib/age-gate", { namedExports: { AGE_GATE_MESSAGE: "age", isAgeCleared: async () => true } });
    ({ submitAssignment } = await import("../app/student/lessons/[lessonId]/actions"));
    ({ gradeSubmission } = await import("../app/teacher/lessons/[lessonId]/actions"));
  });

  const work = (fileName: string) => ({ assignmentId: HOMEWORK, lessonId: ID.L1, storagePath: "p", fileName });

  test("hand in, replace, mark, then no more changes by the student", async () => {
    actor = { id: ID.S1 };
    await submitAssignment(work("one.pdf"));
    await submitAssignment(work("two.pdf"));
    for (const k of ["grade", "feedback", "graded_at"]) assert.ok(!(k in sent), k);
    assert.equal((await row()).file_name, "two.pdf");

    const submissionId = (await db.query<{ id: string }>("select id from assignment_submissions")).rows[0].id;
    await assert.rejects(gradeSubmission({ lessonId: ID.L1, submissionId, grade: 100, feedback: "" }), /Not found/);

    actor = { id: ID.T1 };
    await gradeSubmission({ lessonId: ID.L1, submissionId, grade: 62, feedback: "Good" });
    const marked = await row();
    assert.deepEqual([marked.grade, marked.feedback], ["62", "Good"]);
    assert.ok(marked.graded_at);

    actor = { id: ID.S1 };
    await assert.rejects(submitAssignment(work("three.pdf")));
    assert.deepEqual([(await row()).grade, (await row()).file_name], ["62", "two.pdf"]);
  });
});
