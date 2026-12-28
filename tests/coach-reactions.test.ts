// Love and Follow on teacher/coach profiles (migration 0033, lib/reactions/*), against the real migrations.

import { test, before, beforeEach, describe, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { as, createTestDb, readMigration, rejects } from "./helpers/db";
import { ID, seedWorld } from "./helpers/seed";
import { fakeAdmin, makeFakeAdmin, fakeUserClient, type FakeAdmin } from "./helpers/fake-admin";
import { COACH_NOT_FOUND, getCoachReactions, getCoachTotals, setCoachReaction } from "../lib/reactions/service";

let db: PGlite;
let fake: FakeAdmin;
let signedIn: string | null = null;

before(async () => {
  db = await createTestDb();
  await seedWorld(db);
  fake = makeFakeAdmin(db);
});
beforeEach(async () => {
  await db.exec("delete from coach_reactions");
});

const set = (student: string, coach: unknown, kind: unknown, on: unknown) =>
  setCoachReaction(fake.admin, student, { coachId: coach, kind, on });
const totals = (student: string, coach: string = ID.T2) => getCoachReactions(fake.admin, student, coach);
const rows = async () => (await db.query("select * from coach_reactions")).rows.length;

describe("loving and following", () => {
  test("starts at zero", async () => {
    assert.deepEqual(await totals(ID.S1), { loves: 0, follows: 0, loved: false, following: false });
  });

  test("on, then off again, for each button separately", async () => {
    assert.deepEqual(await set(ID.S1, ID.T2, "love", true), { ok: true, reactions: { loves: 1, follows: 0, loved: true, following: false } });
    assert.deepEqual(await set(ID.S1, ID.T2, "follow", true), { ok: true, reactions: { loves: 1, follows: 1, loved: true, following: true } });
    assert.deepEqual(await set(ID.S1, ID.T2, "love", false), { ok: true, reactions: { loves: 0, follows: 1, loved: false, following: true } });
    assert.deepEqual(await set(ID.S1, ID.T2, "follow", false), { ok: true, reactions: { loves: 0, follows: 0, loved: false, following: false } });
    assert.equal(await rows(), 0);
  });

  test("everyone counts once, and each person sees their own answer", async () => {
    await set(ID.S1, ID.T2, "love", true);
    await set(ID.S2, ID.T2, "love", true); // under 18, guardian approved
    await set(ID.S7, ID.T2, "follow", true);
    assert.deepEqual(await totals(ID.S1), { loves: 2, follows: 1, loved: true, following: false });
    assert.deepEqual(await totals(ID.S7), { loves: 2, follows: 1, loved: false, following: true });
  });

  test("one coach's totals never include another's", async () => {
    await set(ID.S1, ID.T2, "love", true);
    assert.deepEqual(await totals(ID.S1, ID.T4), { loves: 0, follows: 0, loved: false, following: false });
  });

  test("a coach's own totals match what students see, and count nobody else's", async () => {
    assert.deepEqual(await getCoachTotals(fakeAdmin(db), ID.T2), { likes: 0, followers: 0 });
    await set(ID.S1, ID.T2, "love", true);
    await set(ID.S2, ID.T2, "love", true);
    await set(ID.S7, ID.T2, "follow", true);
    assert.deepEqual(await getCoachTotals(fakeAdmin(db), ID.T2), { likes: 2, followers: 1 });
    assert.deepEqual(await getCoachTotals(fakeAdmin(db), ID.T4), { likes: 0, followers: 0 });
  });

  test("repeating a request changes nothing: one love, one follow, however often it is sent", async () => {
    for (let i = 0; i < 5; i++) await set(ID.S1, ID.T2, "love", true);
    assert.equal((await totals(ID.S1))!.loves, 1);
    assert.equal(await rows(), 1);
    for (let i = 0; i < 3; i++) await set(ID.S1, ID.T2, "love", false);
    assert.equal((await totals(ID.S1))!.loves, 0);
  });
});

describe("what the database refuses", () => {
  test("a duplicate row, a self-love or self-follow, and an unknown kind — even from the server", async () => {
    const insert = "insert into coach_reactions (profile_id, coach_id, kind) values ($1, $2, $3)";
    assert.equal(await rejects(db, "service", insert, [ID.S1, ID.T2, "love"]), false);
    assert.equal(await rejects(db, "service", insert, [ID.S1, ID.T2, "love"]), true, "duplicate");
    assert.equal(await rejects(db, "service", insert, [ID.T2, ID.T2, "love"]), true, "self-love");
    assert.equal(await rejects(db, "service", insert, [ID.T2, ID.T2, "follow"]), true, "self-follow");
    assert.equal(await rejects(db, "service", insert, [ID.S1, ID.T2, "hate"]), true, "unknown kind");
  });

  test("a coach can't use it on themselves or anyone else; nor can people who can't open the profile", async () => {
    for (const [who, coach, why] of [
      [ID.T2, ID.T2, "a coach on themselves"],
      [ID.T1, ID.T2, "a coach on another coach"],
      [ID.S3, ID.T2, "guardian approval pending"],
      [ID.S4, ID.T2, "no age record"],
      [ID.S6, ID.T2, "guardian declined"],
      [ID.S1, ID.T3, "an unapproved coach"],
      [ID.S1, ID.S2, "a student is not a coach"],
    ]) {
      for (const kind of ["love", "follow"]) {
        assert.deepEqual(await set(who, coach, kind, true), { ok: false, message: COACH_NOT_FOUND }, why);
      }
      assert.equal(await totals(who, coach), null, why);
    }
    assert.equal(await rows(), 0);
  });

  test("nonsense input is turned away", async () => {
    assert.equal((await set(ID.S1, "not-an-id", "love", true)).ok, false);
    assert.equal((await set(ID.S1, null, "love", true)).ok, false);
    assert.equal((await set(ID.S1, ID.T2, "hate", true)).ok, false);
    assert.equal((await set(ID.S1, ID.T2, "love", "yes")).ok, false);
    assert.equal(await rows(), 0);
  });

  test("browsers can't read, add, change or remove anything, or call the functions", async () => {
    await set(ID.S2, ID.T2, "love", true);
    for (const actor of [{ id: ID.S1 }, { id: ID.S2 }, { id: ID.T2 }, { id: ID.ADMIN }, "anon"] as const) {
      assert.equal(await rejects(db, actor, "select * from coach_reactions"), true, "read");
      assert.equal(await rejects(db, actor, "insert into coach_reactions (profile_id, coach_id, kind) values ($1, $2, 'love')", [ID.S1, ID.T2]), true, "add");
      assert.equal(await rejects(db, actor, "update coach_reactions set coach_id = $1", [ID.T1]), true, "change");
      assert.equal(await rejects(db, actor, "delete from coach_reactions"), true, "remove");
      assert.equal(await rejects(db, actor, "select set_coach_reaction($1, $2, 'love', true)", [ID.S1, ID.T2]), true, "set");
      assert.equal(await rejects(db, actor, "select coach_reaction_summary($1, $2)", [ID.S1, ID.T2]), true, "summary");
    }
    assert.equal(await rows(), 1);
  });
});

describe("the button's server action", () => {
  let react: typeof import("../lib/reactions/actions").reactToCoach;
  before(async () => {
    const at = (p: string) => new URL(p, import.meta.url).href;
    mock.module(at("../lib/supabase/server.ts"), { namedExports: { createClient: async () => fakeUserClient(db, signedIn) } });
    mock.module(at("../lib/supabase/admin.ts"), { namedExports: { createAdminClient: () => fake.admin } });
    mock.module(at("../lib/age-gate.ts"), {
      namedExports: { AGE_GATE_MESSAGE: "age", isAgeCleared: async (id: string) => (await db.query<{ c: boolean }>("select age_cleared($1) c", [id])).rows[0].c },
    });
    mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
    react = (await import("../lib/reactions/actions")).reactToCoach;
  });
  const love = () => react({ coachId: ID.T2, kind: "love", on: true });

  test("uses the signed-in person, whatever else the browser sends", async () => {
    signedIn = ID.S1;
    const result = await react({ coachId: ID.T2, kind: "love", on: true, studentId: ID.S7, profile_id: ID.S7 } as never);
    assert.equal(result.ok, true);
    const [row] = (await db.query<{ profile_id: string }>("select profile_id from coach_reactions")).rows;
    assert.equal(row.profile_id, ID.S1);
  });

  test("turns away visitors, coaches, admins and people whose setup isn't finished", async () => {
    for (const who of [null, ID.T2, ID.T1, ID.ADMIN, ID.S3, ID.S6]) {
      signedIn = who;
      assert.equal((await love()).ok, false, String(who));
    }
    assert.equal(await rows(), 0);
  });
});

describe("existing records and account deletion", () => {
  test("the migration changes no existing record, and can be run twice", async () => {
    const fresh = await createTestDb({ upTo: "0032_payment_review_and_recovery.sql" });
    await seedWorld(fresh);
    const tables = ["profiles", "teacher_profiles", "student_profiles", "activities", "lessons", "subscriptions", "age_records", "platform_settings"];
    const snapshot = async () =>
      Promise.all(tables.map(async (t) => (await fresh.query(`select t::text as r from ${t} t order by 1`)).rows));
    const earlier = await snapshot();
    await fresh.exec(readMigration("0033_coach_loves_and_follows.sql"));
    await fresh.exec(readMigration("0033_coach_loves_and_follows.sql"));
    assert.deepEqual(await snapshot(), earlier);
  });

  test("deleting an account takes its loves and follows out of the totals", async () => {
    await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('bbbbbbbb-0000-4000-8000-0000000000aa', 'gone@test.invalid', '{"role":"student","full_name":"Gone"}');
      insert into age_records (profile_id, date_of_birth, consent_status) values ('bbbbbbbb-0000-4000-8000-0000000000aa', '1990-01-01', 'not_required');`);
    await set("bbbbbbbb-0000-4000-8000-0000000000aa", ID.T2, "love", true);
    await set(ID.S1, ID.T2, "love", true);
    assert.equal((await totals(ID.S1))!.loves, 2);
    await db.query("delete from auth.users where id = 'bbbbbbbb-0000-4000-8000-0000000000aa'");
    assert.equal((await totals(ID.S1))!.loves, 1);
  });

  test("an account kept for its payment records loses its loves and follows too, given and received", async () => {
    const source = readFileSync("app/account/actions.ts", "utf8");
    const scrub = source.slice(source.indexOf("async function scrubAccount"), source.indexOf("export async function deleteMyAccount"));
    for (const column of ["profile_id", "coach_id"]) {
      assert.ok(scrub.includes(`from("coach_reactions").delete().eq("${column}", userId)`), column);
    }
    // The server is really allowed to do that delete.
    await set(ID.S1, ID.T2, "love", true);
    await as(db, "service", () => db.query("delete from coach_reactions where profile_id = $1", [ID.S1]));
    assert.equal(await rows(), 0);
  });
});
