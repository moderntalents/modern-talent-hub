// Every tap inside the app must show something at once: a page without a loading screen above it shows nothing
// until the server has finished, and isn't fetched ahead of time either.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";

test("every section of the app that holds other pages has a loading screen", () => {
  for (const area of ["student", "teacher", "admin"]) {
    const pages = (readdirSync(`app/${area}`, { recursive: true }) as string[])
      .map((p) => p.replaceAll("\\", "/"))
      .filter((p) => p.endsWith("page.tsx"));
    assert.ok(pages.length > 5);
    assert.ok(existsSync(`app/${area}/loading.tsx`), area);
    for (const page of pages) {
      const section = page.split("/")[0];
      if (dirname(page).includes("/")) assert.ok(existsSync(`app/${area}/${section}/loading.tsx`), `${area}/${section}`);
    }
  }
});

test("Settings has one too, in the page's own frame", () => {
  assert.match(readFileSync("app/account/loading.tsx", "utf8"), /<PageLoading \/>/);
});

test("the login button stays busy until the dashboard opens", () => {
  const login = readFileSync("app/login/page.tsx", "utf8");
  assert.match(login, /const loading = signingIn \|\| opening;/);
  assert.match(login, /startOpening\(\(\) => \{\s*router\.push\(target\);/);
});
