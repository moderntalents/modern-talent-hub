// The site's permanent address: email links, the legal pages and the Android app must all use it, and a
// Staging preview must never email a link to the live site (nor the live site a link to a preview).

import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getSiteUrl } from "../lib/site";
import { SITE_URL } from "../lib/legal";
import capacitor from "../capacitor.config";

const LIVE = "https://www.moderntalenthub.online";
const BRANCH = "modern-talent-hub-eeo5-git-some-branch-team.vercel.app";
const KEYS = ["VERCEL_ENV", "VERCEL_BRANCH_URL", "VERCEL_URL", "NEXT_PUBLIC_SITE_URL"] as const;
const original = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));

beforeEach(() => {
  for (const k of KEYS) delete process.env[k];
});
after(() => {
  for (const k of KEYS) if (original[k] !== undefined) process.env[k] = original[k];
});

test("Production links to the permanent address, whatever preview address Vercel also provides", () => {
  assert.equal(getSiteUrl(), LIVE);
  process.env.VERCEL_ENV = "production";
  process.env.VERCEL_BRANCH_URL = BRANCH;
  process.env.VERCEL_URL = BRANCH;
  assert.equal(getSiteUrl(), LIVE);
});

test("Production still refuses a *.vercel.app or http:// override; local development may use localhost", () => {
  process.env.VERCEL_ENV = "production";
  process.env.NEXT_PUBLIC_SITE_URL = "https://something.vercel.app";
  assert.throws(getSiteUrl, /vercel\.app/);
  process.env.NEXT_PUBLIC_SITE_URL = "http://www.moderntalenthub.online";
  assert.throws(getSiteUrl, /https/);
  process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
  assert.equal(getSiteUrl(), "http://localhost:3000");
});

test("a Staging preview links to its own branch address, never to the live site", () => {
  process.env.VERCEL_ENV = "preview";
  process.env.VERCEL_URL = "modern-talent-hub-eeo5-abc123-team.vercel.app";
  assert.equal(getSiteUrl(), "https://modern-talent-hub-eeo5-abc123-team.vercel.app");
  process.env.VERCEL_BRANCH_URL = BRANCH;
  process.env.NEXT_PUBLIC_SITE_URL = LIVE; // even if the live address is set for every environment
  assert.equal(getSiteUrl(), `https://${BRANCH}`);
});

test("a preview that doesn't know its own address refuses instead of falling back to the live site", () => {
  process.env.VERCEL_ENV = "preview";
  assert.throws(getSiteUrl, /address is unknown/);
  process.env.VERCEL_BRANCH_URL = "www.moderntalenthub.online";
  assert.throws(getSiteUrl, /address is unknown/);
});

test("the legal pages and the Android app use the permanent address, and the old domain is gone", () => {
  assert.equal(SITE_URL, LIVE);
  assert.equal(capacitor.server?.url, LIVE);
  assert.deepEqual(capacitor.server?.allowNavigation, ["www.moderntalenthub.online", "moderntalenthub.online"]);
  for (const f of ["lib/site.ts", "lib/legal.ts", "capacitor.config.ts", "mobile/www/index.html", "mobile/www/offline.html", ".env.example", "README.md"]) {
    const text = readFileSync(f, "utf8");
    assert.ok(!/rutechbranding/i.test(text), f);
  }
  for (const f of ["mobile/www/index.html", "mobile/www/offline.html"]) assert.ok(readFileSync(f, "utf8").includes(LIVE), f);
});
