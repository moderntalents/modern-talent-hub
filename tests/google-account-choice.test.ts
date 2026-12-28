// "Continue with Google" must always show Google's account list, on the website and in the Android app. The real
// Supabase library builds the address here; nothing is sent to Google.

import { before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { APP_AUTH_CALLBACK } from "../lib/native-auth";

let opened: URL;
let startNativeGoogleSignIn: () => Promise<{ error?: string }>;

before(async () => {
  const supabase = createClient("https://example.supabase.co", "test", { auth: { flowType: "pkce", persistSession: false } });
  mock.module("@/lib/supabase/client", { namedExports: { createClient: () => supabase } });
  mock.module("@capacitor/browser", { namedExports: { Browser: { open: async ({ url }: { url: string }) => void (opened = new URL(url)) } } });
  ({ startNativeGoogleSignIn } = await import("../lib/native-google"));
});

test("the Android app asks Google to show the account list, and still returns to the app", async () => {
  assert.deepEqual(await startNativeGoogleSignIn(), {});
  assert.equal(opened.searchParams.get("provider"), "google");
  assert.equal(opened.searchParams.get("prompt"), "select_account");
  assert.equal(opened.searchParams.get("redirect_to"), APP_AUTH_CALLBACK);
});

test("the website asks for it too, and still returns to the same address", () => {
  const button = readFileSync("components/auth/GoogleButton.tsx", "utf8");
  assert.match(button, /redirectTo: `\$\{window\.location\.origin\}\/auth\/callback`,\s*queryParams: CHOOSE_GOOGLE_ACCOUNT,/);
});
