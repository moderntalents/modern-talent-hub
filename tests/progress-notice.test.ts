// The one-time notice about progress notes and term reports: what it says, who sees it, and that closing it
// is remembered without storing anything about the person.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { noticeCookie, noticeCookieName, PROGRESS_NOTICE } from "../lib/progress/notice";

const read = (p: string) => readFileSync(p, "utf8").replace(/\r/g, "");
const words = (role: "student" | "teacher") => [PROGRESS_NOTICE[role].title, ...PROGRESS_NOTICE[role].paragraphs].join(" ");

describe("what the notice says", () => {
  for (const role of ["student", "teacher"] as const) {
    test(`${role}: names both records and the Privacy Policy, and stays short`, () => {
      assert.match(words(role), /progress notes/);
      assert.match(words(role), /term assessment reports/);
      assert.match(words(role), /updated our Privacy Policy/);
      assert.ok(words(role).split(/\s+/).length < 100, "keep it short");
    });
  }

  test("student: who can read them, reports only once published, and under-18s are asked to show a guardian", () => {
    assert.match(words("student"), /report once your coach publishes it/);
    assert.match(words("student"), /Only you, the coach who wrote them and Modern Talent Hub administrators/);
    assert.match(words("student"), /under 18, please show this to your parent or guardian/);
  });

  test("coach: told that students and administrators read what they write", () => {
    assert.match(words("teacher"), /student can read a progress note as soon as you save it, and a report once you publish it/);
    assert.match(words("teacher"), /Administrators can read both/);
  });
});

describe("what a parent or guardian is told before approving", () => {
  const flat = (p: string) => read(p).replace(/\s+/g, " ");
  const page = flat("app/guardian/consent/page.tsx");
  const policy = flat("app/privacy/page.tsx");

  test("the permission page lists marks, feedback, progress notes, ratings and term assessment reports", () => {
    const collected = page.slice(page.indexOf("What we collect about them"), page.indexOf("<H2>Live classes"));
    assert.match(collected, /The marks and feedback their teachers give on their assignments\./);
    assert.match(collected, /The progress notes, skill ratings and term assessment reports their coaches write about them\./);
  });

  test("it says who can read them, in line with the Privacy Policy", () => {
    assert.match(page, /each term report once the coach publishes it/);
    for (const text of [page, policy]) {
      assert.match(text, /Other students and other coaches cannot/);
      assert.match(text, /coaches can see the school name of the students enrolled with them, and it appears on the report/);
    }
    assert.match(policy, /The marks and feedback your teachers give on your assignments\./);
    assert.match(policy, /The progress notes, skill ratings and term reports your coaches write about you\./);
  });
});

describe("how it is shown", () => {
  test("it is given only the role and the account id, never a student's name, notes or reports", () => {
    const server = read("components/progress/ProgressNotice.tsx");
    assert.match(server, /\{ role, userId \}: \{ role: NoticeRole; userId: string \}/);
    assert.doesNotMatch(server, /supabase|queries|full_name/);
    assert.match(read("app/student/page.tsx"), /<ProgressNotice role="student" userId=\{session!\.user\.id\} \/>/);
    assert.match(read("app/teacher/page.tsx"), /<ProgressNotice role="teacher" userId=\{session!\.user\.id\} \/>/);
  });

  test("it links to the Privacy Policy, which says closing it is remembered", () => {
    assert.match(read("components/progress/DismissibleNotice.tsx"), /href="\/privacy"/);
    assert.match(read("app/privacy/page.tsx"), /remembers that you closed a notice/);
  });

  test("closing is remembered per account, and the cookie holds nothing personal", () => {
    const a = noticeCookieName("11111111-2222-4333-8444-555555555555");
    const b = noticeCookieName("99999999-2222-4333-8444-555555555555");
    assert.notEqual(a, b);
    assert.equal(a, "mth_progress_notice_11111111");
    assert.equal(noticeCookie(a), `${a}=closed; Path=/; Max-Age=15552000; SameSite=Lax; Secure`);
  });
});
