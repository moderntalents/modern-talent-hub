// Database-level tests for migration 0029 (progress notes and term reports), run against a real Postgres
// with the repository's actual migrations applied, and through the real service code.
//
// The rules under test:
//   * A coach records progress only for a student with an ACTIVE enrolment in that coach's own activity,
//     while approved and while both accounts are age-cleared.
//   * A coach never sees another coach's students, notes or reports.
//   * A student sees only their own notes and their own PUBLISHED reports.
//   * An administrator reads everything; nobody can write from a browser, administrators included.
//   * Account deletion removes a student's records, and unlinks a coach from what they gave students.

import { test, before, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { as, createTestDb, type Actor } from "./helpers/db";
import { ID, seedWorld } from "./helpers/seed";
import { makeFakeAdmin } from "./helpers/fake-admin";
import * as service from "../lib/progress/service";
import { currentPeriod, kenyaToday, type SkillRating } from "../lib/progress/rules";

let db: PGlite;
let admin: service.Admin;

const TODAY = kenyaToday();
const { year: YEAR } = currentPeriod();
const NOT_ENROLLED = /currently enrolled in your activity/;
const RATED: SkillRating[] = [
  { skill: "Passing", level: "meeting" },
  { skill: "Dribbling", level: "beyond" },
];

// S1 (adult) and S2 (guardian-approved child) are enrolled in T2's football club A1. S7 is enrolled in T4's
// chess club A2. S5 has only a pending payment for A1.
before(async () => {
  db = await createTestDb();
  await seedWorld(db);
  await db.exec(`
    insert into subscriptions (student_id, activity_id, teacher_id, status) values
      ('${ID.S2}', '${ID.A1}', '${ID.T2}', 'active'),
      ('${ID.S7}', '${ID.A2}', '${ID.T4}', 'active');
    update student_profiles set school_name = 'Thika Primary', parent_phone = '0700000000' where profile_id = '${ID.S1}';
  `);
  admin = makeFakeAdmin(db).admin as unknown as service.Admin;
});

beforeEach(async () => {
  await db.exec("delete from progress_entries; delete from term_reports; delete from auth_rate_limits;");
});

const note = (over: Partial<service.EntryInput> = {}): service.EntryInput => ({
  studentId: ID.S1,
  activityId: ID.A1,
  date: TODAY,
  skill: "Passing",
  level: "meeting",
  note: "Good short passing today.",
  ...over,
});
const report = (over: Partial<service.ReportInput> = {}): service.ReportInput => ({
  studentId: ID.S1,
  activityId: ID.A1,
  year: YEAR,
  term: 1,
  activityLevel: "Beginner",
  reportDate: TODAY,
  ratings: RATED,
  remarks: "A strong term.",
  ...over,
});

async function ok<T extends object>(result: Promise<service.Result<T>>): Promise<T> {
  const r = await result;
  if (!r.ok) assert.fail(r.message);
  return r;
}
async function refused(result: Promise<service.Result<object>>, message: RegExp) {
  const r = await result;
  assert.equal(r.ok, false, "expected a refusal");
  if (!r.ok) assert.match(r.message, message);
}
const rows = async (sql: string, params: unknown[] = []) => (await db.query<Record<string, unknown>>(sql, params)).rows;
const seen = (actor: Actor, table: "progress_entries" | "term_reports") =>
  as(db, actor, async () => (await db.query<{ id: string }>(`select id from ${table} order by id`)).rows.map((r) => r.id));

/** Runs `fn` with one row changed, then puts it back. */
async function during(change: string, undo: string, fn: () => Promise<void>) {
  await db.exec(change);
  try {
    await fn();
  } finally {
    await db.exec(undo);
  }
}

describe("who a coach may write about", () => {
  test("their own enrolled students, adult or guardian-approved child", async () => {
    await ok(service.saveEntry(admin, ID.T2, note()));
    await ok(service.saveEntry(admin, ID.T2, note({ studentId: ID.S2 })));
    await ok(service.saveReport(admin, ID.T2, report(), false));
    assert.equal((await rows("select 1 from progress_entries")).length, 2);
  });

  test("nobody else: another coach's student, a pending payment, no enrolment, the wrong activity", async () => {
    const cases: [string, Partial<service.EntryInput>][] = [
      [ID.T4, {}], // T4 has nothing to do with S1 or A1
      [ID.T4, { activityId: ID.A2 }], // T4's own activity, but S1 isn't in it
      [ID.T2, { studentId: ID.S7 }], // T4's student
      [ID.T2, { studentId: ID.S7, activityId: ID.A2 }], // T4's student, in T4's activity
      [ID.T2, { studentId: ID.S5 }], // pending payment
      [ID.T2, { activityId: ID.A3 }], // T2's own draft activity, S1 not enrolled
      [ID.T1, {}], // only teaches lessons
      [ID.S1, {}], // a student about themselves
      [ID.ADMIN, {}], // an administrator
    ];
    for (const [who, over] of cases) {
      await refused(service.saveEntry(admin, who, note(over)), NOT_ENROLLED);
      await refused(service.saveReport(admin, who, report(over), true), NOT_ENROLLED);
    }
    assert.equal((await rows("select 1 from progress_entries union all select 1 from term_reports")).length, 0);
  });

  test("a subscription row that names the wrong coach opens nothing", async () => {
    await during(
      `insert into subscriptions (student_id, activity_id, teacher_id, status) values ('${ID.S7}', '${ID.A1}', '${ID.T4}', 'active')`,
      `delete from subscriptions where student_id = '${ID.S7}' and activity_id = '${ID.A1}'`,
      async () => {
        await refused(service.saveEntry(admin, ID.T4, note({ studentId: ID.S7 })), NOT_ENROLLED);
        await refused(service.saveEntry(admin, ID.T2, note({ studentId: ID.S7 })), NOT_ENROLLED);
      },
    );
  });

  test("not after the enrolment ends, not once the coach is unapproved, not if the guardian withdraws", async () => {
    const entry = await ok(service.saveEntry(admin, ID.T2, note({ studentId: ID.S2 })));
    const draft = await ok(service.saveReport(admin, ID.T2, report({ studentId: ID.S2 }), false));
    const blocked = async () => {
      await refused(service.saveEntry(admin, ID.T2, note({ studentId: ID.S2 })), NOT_ENROLLED);
      await refused(service.saveEntry(admin, ID.T2, note({ studentId: ID.S2, entryId: entry.id, note: "changed" })), NOT_ENROLLED);
      await refused(service.deleteEntry(admin, ID.T2, entry.id), NOT_ENROLLED);
      await refused(service.saveReport(admin, ID.T2, report({ studentId: ID.S2 }), true), NOT_ENROLLED);
      await refused(service.setReportPublished(admin, ID.T2, draft.id, true), NOT_ENROLLED);
      await refused(service.deleteReportDraft(admin, ID.T2, draft.id), NOT_ENROLLED);
    };
    const sub = `where student_id = '${ID.S2}' and activity_id = '${ID.A1}'`;
    await during(`update subscriptions set status = 'cancelled' ${sub}`, `update subscriptions set status = 'active' ${sub}`, blocked);
    await during(
      `update subscriptions set current_period_end = now() - interval '1 day' ${sub}`,
      `update subscriptions set current_period_end = null ${sub}`,
      blocked,
    );
    await during(
      `update teacher_profiles set approved = false where profile_id = '${ID.T2}'`,
      `update teacher_profiles set approved = true where profile_id = '${ID.T2}'`,
      blocked,
    );
    await during(
      `update age_records set consent_status = 'declined' where profile_id = '${ID.S2}'`,
      `update age_records set consent_status = 'granted' where profile_id = '${ID.S2}'`,
      blocked,
    );
    assert.equal((await rows("select note from progress_entries"))[0].note, "Good short passing today.");
  });

  test("the student list holds only the coach's own current students, and only a name and school", async () => {
    const { data } = await admin.rpc("progress_roster", { p_teacher: ID.T2 });
    assert.deepEqual((data ?? []).map((r) => r.student_id).sort(), [ID.S1, ID.S2]);
    assert.deepEqual(Object.keys(data![0]).sort(), [
      "activity_id",
      "activity_level",
      "activity_title",
      "activity_type",
      "school_name",
      "student_id",
      "student_name",
    ]);
    const t4 = await admin.rpc("progress_roster", { p_teacher: ID.T4 });
    assert.deepEqual((t4.data ?? []).map((r) => r.student_id), [ID.S7]);
    await during(
      `update teacher_profiles set approved = false where profile_id = '${ID.T2}'`,
      `update teacher_profiles set approved = true where profile_id = '${ID.T2}'`,
      async () => assert.deepEqual((await admin.rpc("progress_roster", { p_teacher: ID.T2 })).data, []),
    );
  });
});

describe("who may read", () => {
  async function fill() {
    const entry = await ok(service.saveEntry(admin, ID.T2, note()));
    const other = await ok(service.saveEntry(admin, ID.T4, note({ studentId: ID.S7, activityId: ID.A2 })));
    const published = await ok(service.saveReport(admin, ID.T2, report({ term: 1 }), true));
    const draft = await ok(service.saveReport(admin, ID.T2, report({ term: 2 }), false));
    const otherReport = await ok(service.saveReport(admin, ID.T4, report({ studentId: ID.S7, activityId: ID.A2 }), true));
    return { entry: entry.id, other: other.id, published: published.id, draft: draft.id, otherReport: otherReport.id };
  }

  test("each person sees exactly what they should", async () => {
    const x = await fill();
    const expected: [string, Actor, string[], string[]][] = [
      ["the coach who wrote them", { id: ID.T2 }, [x.entry], [x.published, x.draft]],
      ["another coach", { id: ID.T4 }, [x.other], [x.otherReport]],
      ["an uninvolved coach", { id: ID.T1 }, [], []],
      ["an unapproved coach", { id: ID.T3 }, [], []],
      ["the student (no drafts)", { id: ID.S1 }, [x.entry], [x.published]],
      ["another student in the same activity", { id: ID.S2 }, [], []],
      ["another coach's student", { id: ID.S7 }, [x.other], [x.otherReport]],
      ["the administrator", { id: ID.ADMIN }, [x.entry, x.other], [x.published, x.draft, x.otherReport]],
    ];
    for (const [who, actor, entries, reports] of expected) {
      assert.deepEqual(await seen(actor, "progress_entries"), [...entries].sort(), `${who}: notes`);
      assert.deepEqual(await seen(actor, "term_reports"), [...reports].sort(), `${who}: reports`);
    }
    for (const table of ["progress_entries", "term_reports"] as const) {
      await assert.rejects(seen("anon", table), /permission denied/, "signed-out visitors");
    }
  });

  test("reopening a report hides it from the student again", async () => {
    const x = await fill();
    await ok(service.setReportPublished(admin, ID.T2, x.published, false));
    assert.deepEqual(await seen({ id: ID.S1 }, "term_reports"), []);
    await ok(service.setReportPublished(admin, ID.T2, x.published, true));
    assert.deepEqual(await seen({ id: ID.S1 }, "term_reports"), [x.published]);
  });

  test("after the enrolment ends the coach and student can still read; an unapproved coach reads nothing", async () => {
    const x = await fill();
    await during(
      `update subscriptions set status = 'cancelled' where student_id = '${ID.S1}'`,
      `update subscriptions set status = 'active' where student_id = '${ID.S1}'`,
      async () => {
        assert.deepEqual(await seen({ id: ID.T2 }, "progress_entries"), [x.entry]);
        assert.deepEqual(await seen({ id: ID.S1 }, "term_reports"), [x.published]);
      },
    );
    await during(
      `update teacher_profiles set approved = false where profile_id = '${ID.T2}'`,
      `update teacher_profiles set approved = true where profile_id = '${ID.T2}'`,
      async () => {
        assert.deepEqual(await seen({ id: ID.T2 }, "progress_entries"), []);
        assert.deepEqual(await seen({ id: ID.T2 }, "term_reports"), []);
        assert.deepEqual(await seen({ id: ID.S1 }, "term_reports"), [x.published], "the student keeps their report");
      },
    );
  });

  test("if a guardian withdraws approval, neither the coach nor the child can read the records", async () => {
    await ok(service.saveEntry(admin, ID.T2, note({ studentId: ID.S2 })));
    await ok(service.saveReport(admin, ID.T2, report({ studentId: ID.S2 }), true));
    await during(
      `update age_records set consent_status = 'declined' where profile_id = '${ID.S2}'`,
      `update age_records set consent_status = 'granted' where profile_id = '${ID.S2}'`,
      async () => {
        for (const id of [ID.T2, ID.S2]) {
          assert.deepEqual(await seen({ id }, "progress_entries"), []);
          assert.deepEqual(await seen({ id }, "term_reports"), []);
        }
      },
    );
  });
});

describe("browsers can never write", () => {
  test("no direct insert, update or delete, for a coach, student, administrator or visitor", async () => {
    const entry = await ok(service.saveEntry(admin, ID.T2, note()));
    const rep = await ok(service.saveReport(admin, ID.T2, report(), true));
    const statements = [
      `insert into progress_entries (student_id, activity_id, teacher_id, activity_title, entry_date, note) values ('${ID.S1}', '${ID.A1}', '${ID.T2}', 'x', current_date, 'x')`,
      `update progress_entries set note = 'changed' where id = '${entry.id}'`,
      `delete from progress_entries where id = '${entry.id}'`,
      `insert into term_reports (student_id, activity_id, teacher_id, year, term, activity_title, report_date) values ('${ID.S1}', '${ID.A1}', '${ID.T2}', ${YEAR}, 3, 'x', current_date)`,
      `update term_reports set ratings = '[]' where id = '${rep.id}'`,
      `delete from term_reports where id = '${rep.id}'`,
    ];
    for (const actor of [{ id: ID.T2 }, { id: ID.S1 }, { id: ID.ADMIN }, "anon"] as Actor[]) {
      for (const sql of statements) await assert.rejects(as(db, actor, () => db.query(sql)), /permission denied/, sql);
    }
  });

  test("the writing functions can't be called by anyone signed in or signed out", async () => {
    const { rows: fns } = await db.query<{ sig: string; auth: boolean; anon: boolean; service: boolean }>(`
      select p.oid::regprocedure::text as sig,
             has_function_privilege('authenticated', p.oid, 'execute') as auth,
             has_function_privilege('anon', p.oid, 'execute') as anon,
             has_function_privilege('service_role', p.oid, 'execute') as service
      from pg_proc p
      where p.proname in ('progress_can_record', 'progress_roster', 'save_progress_entry', 'delete_progress_entry',
        'save_term_report', 'set_term_report_published', 'delete_term_report_draft', 'delete_user_progress')`);
    assert.equal(fns.length, 8);
    for (const f of fns) assert.deepEqual({ auth: f.auth, anon: f.anon, service: f.service }, { auth: false, anon: false, service: true }, f.sig);
  });
});

describe("a coach can change only their own records", () => {
  test("another coach can't edit, delete, publish or reopen them, even knowing the id", async () => {
    const entry = await ok(service.saveEntry(admin, ID.T2, note()));
    const draft = await ok(service.saveReport(admin, ID.T2, report(), false));
    await refused(service.deleteEntry(admin, ID.T4, entry.id), /couldn't be found/);
    await refused(service.setReportPublished(admin, ID.T4, draft.id, true), /couldn't be found/);
    await refused(service.deleteReportDraft(admin, ID.T4, draft.id), /couldn't be found/);
    // T4 tries to overwrite T2's note while naming their own student and activity.
    await refused(service.saveEntry(admin, ID.T4, note({ studentId: ID.S7, activityId: ID.A2, entryId: entry.id })), /couldn't be found/);
    // T2 can't move a note to a different student either.
    await refused(service.saveEntry(admin, ID.T2, note({ studentId: ID.S2, entryId: entry.id })), /couldn't be found/);
    assert.equal((await rows("select 1 from progress_entries where student_id = $1", [ID.S1])).length, 1);
  });

  test("editing and deleting a note works for its author", async () => {
    const entry = await ok(service.saveEntry(admin, ID.T2, note()));
    const again = await ok(service.saveEntry(admin, ID.T2, note({ entryId: entry.id, note: "  Better now.  ", level: null, skill: " " })));
    assert.equal(again.id, entry.id);
    const [row] = await rows("select note, level, skill from progress_entries");
    assert.deepEqual(row, { note: "Better now.", level: null, skill: null });
    await ok(service.deleteEntry(admin, ID.T2, entry.id));
    assert.equal((await rows("select 1 from progress_entries")).length, 0);
  });
});

describe("notes and reports are checked", () => {
  test("bad notes are refused with a clear reason", async () => {
    const tomorrow = new Date(Date.parse(`${TODAY}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
    await refused(service.saveEntry(admin, ID.T2, note({ note: "   " })), /short note/);
    await refused(service.saveEntry(admin, ID.T2, note({ note: "x".repeat(1001) })), /1000 characters/);
    await refused(service.saveEntry(admin, ID.T2, note({ skill: "x".repeat(61) })), /60 characters/);
    await refused(service.saveEntry(admin, ID.T2, note({ level: "excellent" })), /four achievement levels/);
    for (const date of [tomorrow, "2026-02-30", "yesterday", ""]) {
      await refused(service.saveEntry(admin, ID.T2, note({ date })), /isn't in the future/);
    }
    await refused(service.saveEntry(admin, ID.T2, note({ studentId: "1 or 1=1" })), /couldn't be found/);
  });

  test("one report per student, activity and term: saving again updates the same draft", async () => {
    const a = await ok(service.saveReport(admin, ID.T2, report(), false));
    const b = await ok(service.saveReport(admin, ID.T2, report({ remarks: "Updated." }), false));
    assert.equal(a.id, b.id);
    const [row] = await rows("select status, remarks, school_name, activity_title, ratings from term_reports");
    assert.deepEqual(row, {
      status: "draft",
      remarks: "Updated.",
      school_name: "Thika Primary",
      activity_title: "Football club",
      ratings: RATED,
    });
  });

  test("a published report can't be changed or deleted until it is reopened", async () => {
    const r = await ok(service.saveReport(admin, ID.T2, report(), true));
    assert.equal(r.published, true);
    await refused(service.saveReport(admin, ID.T2, report({ remarks: "Sneaky" }), false), /Reopen it first/);
    await refused(service.deleteReportDraft(admin, ID.T2, r.id), /Reopen it first/);
    await ok(service.setReportPublished(admin, ID.T2, r.id, false));
    await ok(service.saveReport(admin, ID.T2, report({ remarks: "Corrected" }), true));
    assert.deepEqual(await rows("select status, remarks from term_reports"), [{ status: "published", remarks: "Corrected" }]);
  });

  test("an incomplete report saves as a draft but isn't published", async () => {
    for (const ratings of [[], [{ skill: "Passing", level: null }]] as SkillRating[][]) {
      await refused(service.saveReport(admin, ID.T2, report({ ratings }), true), /draft is saved.*rate every one/);
      assert.equal((await rows("select status from term_reports"))[0].status, "draft");
    }
  });

  test("bad ratings, terms and dates are refused, and unknown fields are dropped", async () => {
    const bad: [Partial<service.ReportInput>, RegExp][] = [
      [{ ratings: [{ skill: " ", level: "below" }] }, /every skill area a name/],
      [{ ratings: [{ skill: "Passing", level: "meeting" }, { skill: " passing ", level: "below" }] }, /same name/],
      [{ ratings: [{ skill: "Passing", level: "great" as never }] }, /four achievement levels/],
      [{ ratings: Array.from({ length: 13 }, (_, i) => ({ skill: `S${i}`, level: "below" as const })) }, /at most 12/],
      [{ ratings: "all good" as never }, /couldn't be read/],
      [{ term: 4 }, /Choose a term/],
      [{ year: YEAR + 1 }, /Choose a term/],
      [{ year: YEAR - 2 }, /Choose a term/],
      [{ year: YEAR, reportDate: `${YEAR - 1}-12-31` }, /isn't in the future/],
      [{ remarks: "x".repeat(2001) }, /2000 characters/],
      [{ activityLevel: "x".repeat(61) }, /60 characters/],
    ];
    for (const [over, message] of bad) await refused(service.saveReport(admin, ID.T2, report(over), false), message);
    await ok(service.saveReport(admin, ID.T2, report({ ratings: [{ ...RATED[0], extra: "<script>" } as SkillRating] }), false));
    assert.deepEqual((await rows("select ratings from term_reports"))[0].ratings, [RATED[0]]);
  });

  test("writes are rate-limited and fail closed", async () => {
    const slow = makeFakeAdmin(db, { rpcOverride: (n) => (n === "hit_rate_limit" ? { code: "XX000", message: "down" } : null) });
    await refused(service.saveEntry(slow.admin as unknown as service.Admin, ID.T2, note()), /going a bit fast/);
  });
});

describe("account deletion", () => {
  test("a student's notes and reports are all deleted, others' are untouched", async () => {
    await ok(service.saveEntry(admin, ID.T2, note()));
    await ok(service.saveReport(admin, ID.T2, report(), true));
    await ok(service.saveEntry(admin, ID.T2, note({ studentId: ID.S2 })));
    await service.removeUserProgress(admin, ID.S1);
    assert.deepEqual(await rows("select student_id from progress_entries"), [{ student_id: ID.S2 }]);
    assert.equal((await rows("select 1 from term_reports")).length, 0);
  });

  test("a coach's drafts go; notes and published reports stay with the student, unlinked", async () => {
    await ok(service.saveEntry(admin, ID.T2, note()));
    const kept = await ok(service.saveReport(admin, ID.T2, report({ term: 1 }), true));
    await ok(service.saveReport(admin, ID.T2, report({ term: 2 }), false));
    await service.removeUserProgress(admin, ID.T2);
    assert.deepEqual(await rows("select id, teacher_id from term_reports"), [{ id: kept.id, teacher_id: null }]);
    assert.deepEqual(await seen({ id: ID.S1 }, "term_reports"), [kept.id]);
    assert.deepEqual(await seen({ id: ID.T2 }, "term_reports"), []);
    assert.equal((await seen({ id: ID.S1 }, "progress_entries")).length, 1);
  });

  test("it does nothing before the migration is run, and stops the deletion if it fails", async () => {
    const before = makeFakeAdmin(db, { rpcOverride: () => ({ code: "PGRST202", message: "Could not find the function" }) });
    await service.removeUserProgress(before.admin as unknown as service.Admin, ID.S1);
    const broken = makeFakeAdmin(db, { rpcOverride: () => ({ code: "XX000", message: "database exploded" }) });
    await assert.rejects(service.removeUserProgress(broken.admin as unknown as service.Admin, ID.S1), /database exploded/);
  });

  test("deleteMyAccount runs it before either way of removing the account", () => {
    const source = readFileSync("app/account/actions.ts", "utf8");
    const body = source.slice(source.indexOf("export async function deleteMyAccount"));
    const at = body.indexOf("removeUserProgress(admin, user.id)");
    assert.ok(at > 0 && at < body.indexOf("scrubAccount(admin, user.id)") && at < body.indexOf("admin.auth.admin.deleteUser(user.id)"));
  });

  // Last: it removes a coach for good.
  test("deleting the coach's login outright also leaves the student's published report readable", async () => {
    const kept = await ok(service.saveReport(admin, ID.T4, report({ studentId: ID.S7, activityId: ID.A2 }), true));
    await service.removeUserProgress(admin, ID.T4);
    await db.query("delete from auth.users where id = $1", [ID.T4]);
    assert.deepEqual(await rows("select activity_id, teacher_id, activity_title from term_reports"), [
      { activity_id: null, teacher_id: null, activity_title: "Chess club" },
    ]);
    assert.deepEqual(await seen({ id: ID.S7 }, "term_reports"), [kept.id]);
  });
});
