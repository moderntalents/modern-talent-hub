// A student's activity cards: the icons show what is attached, and Enroll only leads to the ways of joining that
// already exist, without ever making a second enrolment.

import { before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { resourceKinds } from "../lib/activities/resources";
import { createTestDb } from "./helpers/db";
import { fakeAdmin, fakeUserClient } from "./helpers/fake-admin";
import { ID, seedWorld } from "./helpers/seed";

const file = (file_name: string, file_type: string | null = null) => ({ file_name, file_type });
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

test("each kind of file gives its own icon, once, and nothing else does", () => {
  assert.deepEqual(resourceKinds([file("kata.mp4", "video/mp4")]), ["video"]);
  assert.deepEqual(resourceKinds([file("Notes.DOCX")]), ["word"]);
  assert.deepEqual(resourceKinds([file("old.doc", "application/msword")]), ["word"]);
  assert.deepEqual(resourceKinds([file("rules.pdf", "application/pdf")]), ["pdf"]);
  assert.deepEqual(resourceKinds([file("a", "application/pdf"), file("b", DOCX), file("c", "video/quicktime")]), ["video", "word", "pdf"]);
  assert.deepEqual(resourceKinds([file("1.pdf"), file("2.pdf"), file("3.PDF", "")]), ["pdf"]);
  assert.deepEqual(resourceKinds([file("photo.jpg", "image/jpeg"), file("slides.pptx"), file("marks.xlsx"), file("pdf"), file("song.mp3", "audio/mpeg")]), []);
  for (const none of [[], null, undefined]) assert.deepEqual(resourceKinds(none), []);
});

test("the card: icons, price, and the right button", () => {
  const card = (price: number, o: { paymentsOn?: boolean; enrolled?: boolean; files?: ReturnType<typeof file>[] } = {}) => ({
    activity: { id: ID.A1, title: "Karate", activity_type: "Karate", price, billing: price ? "one-time" : "free", activity_materials: o.files ?? [] },
    paymentsOn: o.paymentsOn ?? true,
    enrolled: o.enrolled ?? false,
  });
  const cards = [
    card(0, { files: [file("a.mp4"), file("b.docx"), file("c.pdf")] }), card(100, { files: [file("c.pdf")] }),
    card(100, { paymentsOn: false }), card(100, { enrolled: true }), card(0, { enrolled: true, paymentsOn: false }),
  ];
  // Without the tests' "react-server" setting, so the whole card, buttons included, can be drawn.
  const [free, paid, soon, joined, joinedFree] = JSON.parse(
    execFileSync(process.execPath, ["--import", "tsx", "--experimental-test-module-mocks", "--no-warnings", "tests/helpers/render-activity-cards.tsx", JSON.stringify(cards)], {
      encoding: "utf8",
      env: { ...process.env, NODE_OPTIONS: "", NODE_TEST_CONTEXT: undefined },
    }),
  ) as string[];
  const page = `/student/marketplace/${ID.A1}`;

  assert.ok(free.includes(">Video<") && free.includes(">Word<") && free.includes(">PDF<"));
  assert.ok(!paid.includes(">Video<") && !paid.includes(">Word<") && paid.includes(">PDF<"));
  assert.ok(!soon.includes("<svg") && !soon.includes("Attached"));
  for (const html of [free, paid, soon, joined, joinedFree]) {
    assert.ok(!html.includes("→"), "the arrow is gone");
    assert.ok(html.includes(`href="${page}"`), "the card still opens the activity");
    assert.ok(!/<a[^>]*>(?:(?!<\/a>).)*<button/.test(html), "no button inside a link");
  }
  assert.match(free, /<button[^>]*aria-label="Enroll in Karate"[^>]*>Enroll<\/button>/);
  assert.ok(free.includes("Karate · Free"));
  assert.match(paid, new RegExp(`<a[^>]*href="${page}#enrol"[^>]*>Enroll</a>`));
  assert.ok(!paid.includes("<button"), "a priced activity has no button that could join it for free");
  assert.ok(paid.includes("Karate · KSh 100 one-time"));
  assert.match(soon, /<button[^>]*disabled=""[^>]*>Enroll<\/button>/);
  assert.ok(soon.includes("Payments opening soon"));
  for (const html of [joined, joinedFree]) assert.ok(html.includes("✓ Enrolled") && !html.includes(">Enroll<") && !html.includes("opening soon"));
});

test("the payment form is where the button leads, and the card brings no payment code of its own", () => {
  assert.match(readFileSync("app/student/marketplace/[activityId]/page.tsx", "utf8"), /id="enrol"[\s\S]*<SubscribeForm/);
  const button = readFileSync("components/activities/EnrollButton.tsx", "utf8");
  assert.ok(!/mpesa|fetch\(|supabase/i.test(button));
  assert.match(button, /loading=\{pending\}/);
});

let db: PGlite;
let actor: string | null = ID.S7;
let enrolFree: (id: string) => Promise<{ error?: string }>;
before(async () => {
  mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
  mock.module("next/navigation", { namedExports: { redirect: () => {}, notFound: () => {} } });
  mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fakeUserClient(db, actor) } });
  mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => fakeAdmin(db) } });
  ({ enrolFree } = await import("../app/student/marketplace/[activityId]/actions"));
  db = await createTestDb();
  await seedWorld(db);
});
const enrolments = async (activity: string) =>
  (await db.query<{ status: string }>("select status from subscriptions where activity_id = $1 and student_id = $2", [activity, ID.S7])).rows.map((r) => r.status);

test("pressing Enroll many times makes one enrolment", async () => {
  assert.deepEqual(await Promise.all([enrolFree(ID.A2), enrolFree(ID.A2), enrolFree(ID.A2)]), [{}, {}, {}]);
  assert.deepEqual(await enrolFree(ID.A2), {});
  assert.deepEqual(await enrolments(ID.A2), ["active"]);
});

test("a priced activity, a draft, a child without approval and a visitor are refused", async () => {
  await db.exec(`update activities set price = 100 where id = '${ID.A1}'`);
  assert.match((await enrolFree(ID.A1)).error!, /has a price/);
  assert.match((await enrolFree(ID.A3)).error!, /not found/);
  assert.deepEqual([await enrolments(ID.A1), await enrolments(ID.A3)], [[], []]);
  for (const who of [ID.S3, null]) {
    actor = who;
    assert.ok((await enrolFree(ID.A2)).error);
  }
  const all = await db.query("select 1 from subscriptions where activity_id = $1", [ID.A2]);
  assert.equal(all.rows.length, 1);
});
