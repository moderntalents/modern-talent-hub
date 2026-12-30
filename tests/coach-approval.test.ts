// Automatic approval of new coaches (migration 0041), beside manual approval.
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { as, createTestDb } from "./helpers/db";
import { ID, seedWorld } from "./helpers/seed";

const id = (n: number) => `aaaaaaaa-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`;

describe("coach approval", () => {
  let db: PGlite, n = 0;
  const admin = { id: ID.ADMIN as string };
  const user = (uid: string) => ({ id: uid });
  const setMode = (on: boolean, who = admin) => as(db, who, () => db.query(
    "insert into platform_settings (key, value) values ('coach_approval_automatic', $1) on conflict (key) do update set value = excluded.value", [JSON.stringify(on)]));
  const coach = async (o: { name?: string; phone?: string; specialty?: string; confirmed?: boolean; age?: string | null } = {}) => {
    const c = id(++n);
    await db.query("insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, $3, $4)", [c, `${c}@test.invalid`, o.confirmed === false ? null : "2026-01-01",
      JSON.stringify({ role: "teacher", full_name: o.name ?? "New Coach", phone: o.phone ?? `07000000${10 + n}`, specialty: o.specialty ?? "Chess" })]);
    if (o.age !== null) await db.query("insert into age_records (profile_id, date_of_birth, guardian_email, consent_status) values ($1, '1990-01-01', 'g@test.invalid', $2)", [c, o.age ?? "not_required"]);
    return c;
  };
  const check = async (c: string) => (await db.query<{ ok: boolean }>("select check_coach_approval($1) as ok", [c])).rows[0].ok;
  const row = async (c: string) => Object.values((await db.query<Record<string, unknown>>("select approved, approval_source from teacher_profiles where profile_id = $1", [c])).rows[0]);
  before(async () => { db = await createTestDb(); await seedWorld(db); });

  test("manual by default: nobody is approved without a person, and those approved stay so", async () => {
    const c = await coach();
    assert.equal(await check(c), false);
    assert.equal(await check(ID.T1), true);
    await as(db, admin, () => db.query("update teacher_profiles set approved = true where profile_id = $1", [c]));
    assert.deepEqual(await row(c), [true, "person"]);
  });

  test("only an administrator can switch, and browsers can't ask for approval or forge it", async () => {
    for (const who of [ID.T3, ID.S1]) await assert.rejects(setMode(true, user(who)));
    await assert.rejects(as(db, user(ID.T3), () => db.query("select check_coach_approval($1)", [ID.T3])), /permission denied/);
    await assert.rejects(as(db, user(ID.T3), () => db.query("update teacher_profiles set approved = true where profile_id = $1", [ID.T3])), /administrator/);
    await as(db, user(ID.T3), () => db.query("update teacher_profiles set approval_source = 'automatic' where profile_id = $1", [ID.T3]));
    assert.deepEqual(await row(ID.T3), [false, null]);
  });

  test("automatic: a new, complete, adult coach is approved; everyone else waits", async () => {
    const earlier = await coach();
    await setMode(true);
    assert.equal(await check(earlier), false); // was already waiting
    const good = await coach({ phone: "0711 111 111" });
    assert.equal(await check(good), true);
    assert.deepEqual(await row(good), [true, "automatic"]);
    for (const [why, o] of Object.entries({ email: { confirmed: false }, noAge: { age: null }, child: { age: "granted" }, childPending: { age: "pending" }, name: { name: "X" }, specialty: { specialty: "" }, phone: { phone: "" }, samePhone: { phone: "+254711111111" } }))
      assert.equal(await check(await coach(o)), false, why);
    assert.equal(await check(ID.S1), false); // a student
    const history = (await db.query("select changed_by from platform_settings_history where key = 'coach_approval_automatic'")).rows;
    assert.deepEqual(history, [{ changed_by: ID.ADMIN }]);
  });

  test("a coach an administrator revoked is not approved again by the app", async () => {
    const c = await coach();
    assert.equal(await check(c), true);
    await as(db, admin, () => db.query("update teacher_profiles set approved = false where profile_id = $1", [c]));
    assert.equal(await check(c), false);
    assert.deepEqual(await row(c), [false, "person"]);
  });

  test("back to manual: new coaches wait, approved ones stay; the undo keeps every approval", async () => {
    const approved = async () => (await db.query("select profile_id, approved from teacher_profiles order by 1")).rows;
    const c = await coach();
    await setMode(false);
    assert.equal(await check(c), false);
    const before = await approved();
    await db.exec(readFileSync("supabase/rollback/0041_automatic_coach_approval_rollback.sql", "utf8"));
    assert.deepEqual(await approved(), before);
    await db.exec(readFileSync("supabase/migrations/0041_automatic_coach_approval.sql", "utf8"));
  });
});
