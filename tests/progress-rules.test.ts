// The pure rules behind progress notes and term reports (lib/progress/rules.ts).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  LEVELS,
  currentPeriod,
  formatDay,
  friendlyProgressError,
  kenyaToday,
  officialSkills,
  parsePeriod,
  publishProblem,
  readRatings,
  writablePeriods,
} from "../lib/progress/rules";

test("the scale and the Karate skill areas are the official form's, in its order", () => {
  assert.deepEqual(LEVELS.map((l) => l.label), [
    "Beyond Expectation",
    "Meeting Expectation",
    "Approaching Expectation",
    "Below Expectation",
  ]);
  assert.deepEqual(officialSkills("karate"), ["Stance", "Power", "Punching", "Kicking", "Blocks"]);
  assert.deepEqual(officialSkills("football"), [], "no list is invented for other activities");
  assert.deepEqual(officialSkills(null), []);
});

test("terms follow the Kenyan calendar date, not the server's", () => {
  // 21:30 UTC on 31 December is already 1 January in Nairobi.
  const newYear = new Date("2026-12-31T21:30:00Z");
  assert.equal(kenyaToday(newYear), "2027-01-01");
  assert.deepEqual(currentPeriod(newYear), { year: 2027, term: 1 });
  assert.deepEqual(currentPeriod(new Date("2026-05-01T12:00:00Z")), { year: 2026, term: 2 });
  assert.deepEqual(currentPeriod(new Date("2026-09-01T12:00:00Z")), { year: 2026, term: 3 });
});

test("only this year's and last year's terms can be opened in the editor", () => {
  const now = new Date("2026-12-15T12:00:00Z");
  assert.deepEqual(parsePeriod("2026-3", now), { year: 2026, term: 3 });
  for (const bad of ["2024-3", "2027-1", "2026-4", "2026-0", "2026", "", "2026-3x", "../2026-3"]) {
    assert.equal(parsePeriod(bad, now), null, bad);
  }
  assert.equal(writablePeriods(now).length, 6);
  assert.deepEqual(writablePeriods(now)[0], { year: 2026, term: 3 });
});

test("ratings are read back safely and an incomplete report can't be published", () => {
  assert.deepEqual(readRatings([{ skill: "Stance", level: "meeting" }, { skill: "Power", level: "x" }, null, 3, { level: "below" }]), [
    { skill: "Stance", level: "meeting" },
    { skill: "Power", level: null },
  ]);
  assert.deepEqual(readRatings("nonsense"), []);
  assert.match(publishProblem([]) ?? "", /at least one/);
  assert.match(publishProblem([{ skill: "Stance", level: null }]) ?? "", /rate every one/);
  assert.equal(publishProblem([{ skill: "Stance", level: "below" }]), null);
});

test("dates are shown without shifting a day, and errors never leak database text", () => {
  assert.equal(formatDay("2026-12-15"), "15 Dec 2026");
  assert.match(friendlyProgressError({ message: 'relation "x" violates something' }), /Something went wrong/);
  assert.match(friendlyProgressError({ code: "PGRST205", message: "no table" }), /aren't switched on yet/);
});

test("every reason the database raises has words for people", () => {
  const sql = readFileSync("supabase/migrations/0029_progress_and_term_reports.sql", "utf8");
  const reasons = new Set([...sql.matchAll(/raise exception 'progress:([a-z_]+)'/g)].map((m) => m[1]));
  assert.ok(reasons.size > 10);
  for (const r of reasons) assert.doesNotMatch(friendlyProgressError({ message: `progress:${r}` }), /Something went wrong/, r);
});

test("every server action finds out who is asking before it uses the server's key", () => {
  const source = readFileSync("lib/progress/actions.ts", "utf8");
  const guard = source.slice(source.indexOf("async function asCoach"), source.indexOf("export async function"));
  const order = ["auth.getUser()", 'profile?.role !== "teacher"', "isAgeCleared(", "createAdminClient()"].map((s) => guard.indexOf(s));
  assert.ok(order.every((i) => i > 0));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  const actions = source.match(/export async function [\s\S]*?\n}/g) ?? [];
  assert.equal(actions.length, 5);
  for (const a of actions) assert.match(a, /return asCoach\(/);
});
