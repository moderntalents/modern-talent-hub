import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { captureCriticalPaymentAlert } from "@/lib/sentry-alert";

// TEMPORARY, TEST-ONLY ROUTE — not part of the app, not linked from any UI.
// Exists solely to verify captureCriticalPaymentAlert() delivers to Sentry
// without going through applyStkCallback() or touching any payment data.
// No payment record, STK push, or database write happens here.
//
// Gated by a one-time access token hardcoded below (NOT an environment
// variable — this file itself is deleted right after the test, so the
// token's lifetime is this commit's lifetime, not an env var's). Never
// logged, never echoed back in any response.
//
// To be deleted immediately after the isolation test is confirmed — see the
// MTH Sentry integration verification task this was added for.
const ONE_TIME_ACCESS_TOKEN = "HwU4yuXfM_W6a8DJV3Fv9UpESmfxDwyB";

function hasValidToken(request: Request): boolean {
  const provided = new URL(request.url).searchParams.get("key") ?? "";
  const expected = ONE_TIME_ACCESS_TOKEN;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  if (!hasValidToken(request)) {
    // Deliberately generic 404 — does not confirm the route exists or leak
    // anything about why access was denied.
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  await captureCriticalPaymentAlert(
    "MTH Sentry isolation test — synthetic, no payment involved (temporary debug route)",
  );
  return NextResponse.json({ ok: true, note: "synthetic Sentry test message sent (if SENTRY_DSN is configured)" });
}
