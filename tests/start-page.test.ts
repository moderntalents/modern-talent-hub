// Opening the app at "/": someone signed in goes straight to their dashboard, and a renewed login goes with them.

import { test, before, mock } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

let user: { id: string } | null = null;
let renewed = false;
let proxy: typeof import("../proxy").proxy;

before(async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL ??= "https://example.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "test";
  type Cookies = { cookies: { setAll: (c: { name: string; value: string; options: object }[]) => void } };
  mock.module("@supabase/ssr", {
    namedExports: {
      createServerClient: (_url: string, _key: string, { cookies }: Cookies) => ({
        auth: {
          getUser: async () => {
            if (renewed) cookies.setAll([{ name: "login", value: "new", options: { path: "/", maxAge: 100, httpOnly: true } }]);
            return { data: { user } };
          },
        },
        from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: "student" } }) }) }) }),
      }),
    },
  });
  ({ proxy } = await import("../proxy"));
});
const open = (path: string) => proxy(new NextRequest(`https://mth.test${path}`));

test("signed in: straight to the dashboard, keeping a login renewed on the way", async () => {
  user = { id: "u" };
  renewed = true;
  const res = await open("/");
  assert.equal(res.headers.get("location"), "https://mth.test/student");
  assert.equal(res.cookies.get("login")?.value, "new");
  assert.match(res.headers.get("set-cookie") ?? "", /Max-Age=100.*HttpOnly/i);
});

test("signed out: the start page opens, and the dashboards still ask for a login", async () => {
  user = null;
  renewed = false;
  assert.equal((await open("/")).headers.get("location"), null);
  assert.equal((await open("/teacher")).headers.get("location"), "https://mth.test/login?next=%2Fteacher");
});
