// Sharing links: what a visitor who is not logged in can see (lib/share/service.ts), against the real
// migrations, and where a shared link may send someone after login (lib/share/rules.ts).

import { test, before, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb } from "./helpers/db";
import { ID, seedWorld } from "./helpers/seed";
import { fakeAdmin } from "./helpers/fake-admin";
import { getPublicActivity, getPublicCoach } from "../lib/share/service";
import { CONTACT_HIDDEN, hideContacts, previewText, readReturnCookie, sharedPath, withNext } from "../lib/share/rules";

type Admin = Parameters<typeof getPublicCoach>[0];
const URL_BASE = "https://project.supabase.co";
const SECRET = "SECRET-MARKER";

let db: PGlite;
let admin: Admin;
const selected: string[] = [];

before(async () => {
  db = await createTestDb();
  await seedWorld(db);
  await db.exec(`
    update profiles set phone = '0799${SECRET}' where id = '${ID.T2}';
    update teacher_profiles set specialty = 'Football', bio = 'Ten years of coaching. Call 0712 345 678 or me@example.com',
      mpesa_number = '${SECRET}', bank_name = '${SECRET}', bank_account = '${SECRET}', wallet_balance = 4321 where profile_id = '${ID.T2}';
    update activities set description = E'Learn passing.\\nBring water.', level = 'Beginner', age_range = '8-12',
      location = '${SECRET} field', price = 200 where id = '${ID.A1}';
    insert into activity_materials (activity_id, file_name, storage_path) values ('${ID.A1}', '${SECRET}.pdf', '${ID.A1}/${SECRET}.pdf');
    insert into live_sessions (kind, activity_id, teacher_id, scheduled_at, duration_minutes, room_name)
      values ('activity', '${ID.A1}', '${ID.T2}', '2027-01-09 10:00+03', 60, '${SECRET}-room');
    insert into activities (id, teacher_id, category, activity_type, title, status)
      values ('ffffffff-0000-4000-8000-000000000009', '${ID.T3}', 'sports', 'football', 'Unapproved club', 'published');
  `);
  // The service-role client, noting every column list that is asked for.
  const service = fakeAdmin(db) as unknown as { from: (t: string) => { select: (c: string) => unknown } };
  admin = {
    from: (table: string) => {
      const q = service.from(table);
      const select = q.select.bind(q);
      q.select = (cols: string) => (selected.push(`${table}: ${cols}`), select(cols));
      return q;
    },
  } as unknown as Admin;
});

const coach = (id: unknown) => getPublicCoach(admin, id, URL_BASE);
const activity = (id: unknown) => getPublicActivity(admin, id, URL_BASE);

describe("a coach's public profile", () => {
  test("shows exactly the agreed details", async () => {
    assert.deepEqual(await coach(ID.T2), {
      id: ID.T2,
      name: "Teacher Two",
      avatarSrc: null,
      specialty: "Football",
      bio: `Ten years of coaching. Call ${CONTACT_HIDDEN} or ${CONTACT_HIDDEN}`,
      role: "Coach",
      activities: [{ id: ID.A1, title: "Football club", label: "Sports · Football", price: 200, billing: "month" }],
    });
  });

  test("someone with only published lessons is a Teacher, and no lesson is shown", async () => {
    const teacher = await coach(ID.T1);
    assert.equal(teacher?.role, "Teacher");
    assert.deepEqual(teacher?.activities, []);
    assert.ok(!JSON.stringify(teacher).includes("Fractions"));
  });

  test("only a safe picture address is used", async () => {
    await db.exec(`alter table profiles disable trigger user; update profiles set avatar_url = 'https://evil.example/x.jpg' where id = '${ID.T4}'; alter table profiles enable trigger user;`);
    const stored = await db.query<{ avatar_url: string }>(`select avatar_url from profiles where id = '${ID.T4}'`);
    assert.match(stored.rows[0].avatar_url, /evil/, "the bad address really is stored");
    assert.equal((await coach(ID.T4))?.avatarSrc, null);
  });

  test("not available: unapproved, nothing published, a student, an administrator, unknown or nonsense ids", async () => {
    for (const id of [ID.T3, ID.S1, ID.S2, ID.ADMIN, "99999999-0000-4000-8000-000000000001", "x", "", null, undefined, `${ID.T2}' or 1=1`]) {
      assert.equal(await coach(id), null, String(id));
    }
    await db.exec(`update activities set status = 'draft' where id = '${ID.A2}'`);
    assert.equal(await coach(ID.T4), null, "nothing published");
    await db.exec(`update activities set status = 'published' where id = '${ID.A2}'`);
    assert.ok(await coach(ID.T4));
  });

  test("not available while the coach's own account setup is unfinished", async () => {
    await db.exec(`update age_records set consent_status = 'pending', guardian_email = 'g@test.invalid' where profile_id = '${ID.T2}'`);
    assert.equal(await coach(ID.T2), null);
    assert.equal(await activity(ID.A1), null);
    await db.exec(`update age_records set consent_status = 'not_required', guardian_email = null where profile_id = '${ID.T2}'`);
    assert.ok(await coach(ID.T2));
  });
});

describe("a public activity", () => {
  test("shows exactly the agreed details", async () => {
    assert.deepEqual(await activity(ID.A1), {
      id: ID.A1,
      title: "Football club",
      label: "Sports · Football",
      description: "Learn passing.\nBring water.",
      level: "Beginner",
      ageRange: "8-12",
      price: 200,
      billing: "month",
      coach: { id: ID.T2, name: "Teacher Two", avatarSrc: null, specialty: "Football" },
    });
  });

  test("not available: a draft, an unapproved coach's activity, unknown or nonsense ids", async () => {
    for (const id of [ID.A3, "ffffffff-0000-4000-8000-000000000009", ID.L1, "99999999-0000-4000-8000-000000000001", "x", null]) {
      assert.equal(await activity(id), null, String(id));
    }
  });

  test("the same link stops when it is unpublished and works again when it is republished", async () => {
    await db.exec(`update activities set status = 'draft' where id = '${ID.A1}'`);
    assert.equal(await activity(ID.A1), null);
    assert.equal(await coach(ID.T2), null, "and it leaves the coach's profile");
    await db.exec(`update activities set status = 'published', title = 'New name' where id = '${ID.A1}'`);
    assert.equal((await activity(ID.A1))?.title, "New name");
    await db.exec(`update activities set title = 'Football club' where id = '${ID.A1}'`);
  });
});

describe("nothing private", () => {
  test("no phone, payment detail, location, file, class room or student is in what is returned", async () => {
    const all = JSON.stringify([await coach(ID.T2), await activity(ID.A1)]);
    for (const word of [SECRET, "4321", "0712", "example.com", "Skating", "Student", "2027"]) assert.ok(!all.includes(word), word);
  });

  test("private columns and tables are never even asked for", () => {
    const asked = selected.join("\n");
    assert.ok(selected.length > 0);
    assert.doesNotMatch(asked, /\*|phone|email|mpesa|bank|wallet|payout|location|date_of_birth|video|storage/);
    assert.doesNotMatch(asked, /materials|live_|subscriptions|payment|student|messages/);
  });

  test("a database problem is an error, not 'not available'", async () => {
    const broken = { from: () => { const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: null, error: { message: "down" } }) }; return q; } };
    await assert.rejects(getPublicActivity(broken as unknown as Admin, ID.A1), /down/);
  });
});

describe("text a coach typed", () => {
  test("phone numbers and emails are hidden", () => {
    for (const contact of ["0712345678", "0712 345 678", "0110-345-678", "+254 712 345678", "254712345678", "+44 7911 123456", "a.b@mail.co.ke", "(0712) 345 678"]) {
      const out = hideContacts(`Reach me on ${contact} today`);
      assert.ok(out.includes(CONTACT_HIDDEN) && !/\d{3}/.test(out) && !out.includes("mail"), `${contact} -> ${out}`);
    }
    assert.ok(!hideContacts("https://wa.me/254712345678").includes("712"));
  });

  test("ordinary numbers stay", () => {
    for (const text of ["Ages 8-12, KSh 1,500 a month", "Since 2009, 3 black belts", "9 January 2027 at 10:00", "Term 1 2026/2027"]) {
      assert.equal(hideContacts(text), text);
    }
  });

  test("preview lines are one line and cut at a word", () => {
    assert.equal(previewText(" a\n\n b "), "a b");
    const cut = previewText("word ".repeat(100));
    assert.ok(cut.length <= 160 && cut.endsWith("word…"));
  });
});

describe("coming back after login", () => {
  test("only shared coach and activity pages are accepted", () => {
    assert.equal(sharedPath(`/coach/${ID.T2}`), `/coach/${ID.T2}`);
    assert.equal(sharedPath(`/activity/${ID.A1.toUpperCase()}`), `/activity/${ID.A1}`);
    for (const bad of [
      "https://evil.example", "//evil.example", `//evil.example/coach/${ID.T2}`, "/\\evil.example", "/admin", "/teacher/wallet", "/coach/x", "/coach/",
      `/coach/${ID.T2}/..`, `/coach/${ID.T2}?a=1`, `/coach/${ID.T2}#x`, `/coach/${ID.T2}\n`, ` /coach/${ID.T2}`, `/lesson/${ID.L1}`, "", null, undefined, 5, [`/coach/${ID.T2}`],
    ]) assert.equal(sharedPath(bad), null, String(bad));
  });

  test("the login link and the Google cookie carry it, and drop anything else", () => {
    const path = `/activity/${ID.A1}`;
    assert.equal(withNext("/login", path), `/login?next=${encodeURIComponent(path)}`);
    assert.equal(withNext("/login", "https://evil.example"), "/login");
    assert.equal(readReturnCookie(encodeURIComponent(path)), path);
    for (const bad of ["", null, undefined, "%", "%2F%2Fevil.example", "/admin"]) assert.equal(readReturnCookie(bad), null);
  });
});

describe("the pages", () => {
  const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

  test("public pages take their data only from lib/share, and contain no enrol, pay, Love or Follow action", () => {
    for (const p of ["app/coach/[coachId]/page.tsx", "app/activity/[activityId]/page.tsx", "components/public/PublicShell.tsx"]) {
      assert.doesNotMatch(read(p), /supabase|enrolFree|SubscribeForm|mpesa|reactToCoach|getSignedUrl/i, p);
    }
  });

  test("a draft has no Share Activity button", () => {
    assert.match(read("components/share/ShareActivity.tsx"), /if \(activity\.status !== "published"\) return null;/);
  });
});
