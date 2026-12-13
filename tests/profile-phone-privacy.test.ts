// Privacy fix (migration 0028): profiles.phone must not be readable by any browser session — visitors could
// read every coach's number through the public coach-profile policy — while everything else about public coach
// profiles keeps working, people can still save their own number, and the server keeps full access.

import { test, before, describe } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, readMigration, type Actor } from "./helpers/db";
import { ID, seedWorld } from "./helpers/seed";
import { attemptOn } from "./helpers/payments";
import { PROFILE_VISIBLE_COLUMNS } from "../lib/profile-columns";

const MIGRATION = "0028_hide_profile_phone.sql";
const PHONE = "0700000111";

let db: PGlite;
let attempt: ReturnType<typeof attemptOn>;

before(async () => {
  db = await createTestDb();
  attempt = attemptOn(db);
  await seedWorld(db);
  await db.query("update profiles set phone = $1 where id = $2", [PHONE, ID.T2]);
});

const denied = (o: { ok: boolean; error?: string }) => !o.ok && /permission denied/i.test(o.error ?? "");
const BROWSERS: [string, Actor][] = [
  ["visitor", "anon"],
  ["student", { id: ID.S1 }],
  ["another coach", { id: ID.T4 }],
  ["the coach", { id: ID.T2 }],
  ["administrator", { id: ID.ADMIN }],
];

test("the problem is real: without 0028 a visitor can read a coach's phone number", async () => {
  const old = await createTestDb({ include: (f) => f !== MIGRATION });
  await seedWorld(old);
  await old.query("update profiles set phone = $1 where id = $2", [PHONE, ID.T2]);
  const tryOld = attemptOn(old);
  const read = () => tryOld("anon", "select phone from profiles where id = $1", [ID.T2]);
  const r = await read();
  assert.ok(r.ok);
  assert.deepEqual(r.rows, [{ phone: PHONE }]);
  // …and applying 0028 to that same database, twice, closes it without changing any data.
  const before = (await old.query("select * from profiles order by id")).rows;
  await old.exec(readMigration(MIGRATION));
  await old.exec(readMigration(MIGRATION));
  assert.ok(denied(await read()));
  assert.deepEqual((await old.query("select * from profiles order by id")).rows, before);
});

describe("no browser session can read a phone number", () => {
  for (const [who, actor] of BROWSERS) {
    test(who, async () => {
      for (const sql of [
        "select phone from profiles",
        "select * from profiles",
        "select to_jsonb(p) from profiles p",
        `select id from profiles where phone = '${PHONE}'`,
        "select id from profiles order by phone",
        "select count(phone) from profiles",
        "select t.id, p.phone from activities t join profiles p on p.id = t.teacher_id",
        `update profiles set full_name = full_name where id = '${ID.T2}' returning phone`,
      ]) {
        assert.ok(denied(await attempt(actor, sql)), sql);
      }
    });
  }
});

describe("public coach profiles keep working", () => {
  test("everyone still sees each coach's name, picture and role — and visitors still see only coaches", async () => {
    const coaches = (await db.query("select id from profiles where role = 'teacher' order by id")).rows;
    assert.ok(coaches.length > 0);
    for (const [who, actor] of BROWSERS) {
      const r = await attempt(actor, `select ${PROFILE_VISIBLE_COLUMNS} from profiles where role = 'teacher' order by id`);
      assert.ok(r.ok, who);
      assert.deepEqual(r.rows.map((x) => ({ id: x.id })), coaches, who);
      assert.ok(r.rows.every((x) => x.full_name && !("phone" in x)), who);
    }
    const all = await attempt("anon", "select role from profiles");
    assert.ok(all.ok && all.rows.every((x) => x.role === "teacher"));
  });

  test("a student still gets the coach's name with a published activity", async () => {
    const r = await attempt(
      { id: ID.S1 },
      "select a.id, p.full_name from activities a join profiles p on p.id = a.teacher_id where a.status = 'published'",
    );
    assert.ok(r.ok && r.rows.length > 0 && r.rows.every((x) => x.full_name));
  });
});

describe("authorised use is preserved", () => {
  test("people can still save their own name and phone, but nobody else's", async () => {
    const own = await attempt({ id: ID.T4 }, "update profiles set full_name = 'Coach Four', phone = '0700000222' where id = $1 returning id", [ID.T4]);
    assert.ok(own.ok && own.rows.length === 1);
    assert.deepEqual((await db.query("select phone from profiles where id = $1", [ID.T4])).rows, [{ phone: "0700000222" }]);
    const other = await attempt({ id: ID.T4 }, "update profiles set phone = '0' where id = $1 returning id", [ID.T2]);
    assert.ok(other.ok && other.rows.length === 0);
  });

  test("a person still reads their own profile, and an administrator still reads everyone's", async () => {
    const mine = await attempt({ id: ID.S1 }, `select ${PROFILE_VISIBLE_COLUMNS} from profiles where id = $1`, [ID.S1]);
    assert.ok(mine.ok && mine.rows.length === 1);
    const total = (await db.query("select id from profiles")).rows.length;
    const admin = await attempt({ id: ID.ADMIN }, `select ${PROFILE_VISIBLE_COLUMNS} from profiles`);
    assert.ok(admin.ok && admin.rows.length === total);
  });

  test("the server (service role) still reads phone numbers", async () => {
    const r = await attempt("service", "select phone from profiles where id = $1", [ID.T2]);
    assert.ok(r.ok);
    assert.deepEqual(r.rows, [{ phone: PHONE }]);
  });
});

describe("the app matches the database", () => {
  test("PROFILE_VISIBLE_COLUMNS is every column except phone, and matches the grant for both browser roles", async () => {
    const all = (await db.query<{ c: string }>(
      "select column_name as c from information_schema.columns where table_schema = 'public' and table_name = 'profiles'",
    )).rows.map((r) => r.c);
    const expected = all.filter((c) => c !== "phone").sort();
    assert.deepEqual(PROFILE_VISIBLE_COLUMNS.split(",").map((c) => c.trim()).sort(), expected);
    for (const role of ["anon", "authenticated"]) {
      const granted = (await db.query<{ c: string }>(
        "select column_name as c from information_schema.column_privileges where table_schema = 'public' and table_name = 'profiles' and grantee = $1 and privilege_type = 'SELECT'",
        [role],
      )).rows.map((r) => r.c);
      assert.deepEqual(granted.sort(), expected, role);
    }
  });

  test("only lib/profile-phone.ts reads a profile phone number, and nothing selects \"*\" from profiles", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(name)) files.push(path);
      }
    };
    for (const dir of ["app", "lib", "components"]) walk(dir);
    files.push("proxy.ts");
    const offenders = files.filter((f) => {
      if (f === join("lib", "profile-phone.ts")) return false;
      const src = readFileSync(f, "utf8");
      return (
        /from\("profiles"\)\s*\.select\(\s*["'`][^"'`]*(\*|\bphone\b)/.test(src) || // direct
        /profiles(![a-z_]+)?\(\s*[^)]*(\*|\bphone\b)/.test(src) // embedded in another table's select
      );
    });
    assert.deepEqual(offenders, []);
  });
});
