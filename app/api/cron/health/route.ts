import { NextResponse } from "next/server";

// Harmless Staging-only health-check endpoint for verifying the external
// reconciliation relay's full connectivity chain (Cloudflare Worker ->
// Vercel Protection Bypass -> this app's own CRON_SECRET check) without
// touching any payment, withdrawal, or database logic.
//
// Deliberately has NO database access and NO business logic: no Supabase
// client, no imports beyond NextResponse. It only ever returns a static
// { ok: true } once auth passes.
//
// Preview-only by construction: on any environment other than Preview this
// always returns 404, so it cannot run or respond on Production even if this
// branch were ever deployed there. Mirrors the same VERCEL_ENV gate already
// used by app/api/mpesa/callback/[secret]/route.ts.
//
// Authenticated the same way the real sweep routes are: a bearer token
// checked against CRON_SECRET. Fails closed on a missing/mismatched secret
// or missing env var.
//
// POST-only to match the existing cron routes' convention, and to match what
// the Cloudflare relay forwards (it only ever sends POST).
export async function POST(request: Request) {
  if (process.env.VERCEL_ENV !== "preview") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const expectedSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  if (!expectedSecret || authHeader !== `Bearer ${expectedSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({ ok: true });
}
