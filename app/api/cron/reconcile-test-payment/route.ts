import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { reconcilePendingPayment } from "@/lib/mpesa-payments";

// TEMPORARY, Staging-only debugging endpoint for exactly one approved sandbox
// payment — NOT for permanent use. See commit message / PR description for
// full context. Must be deleted once the one approved test run is complete
// and cleanup is separately approved.
//
// The payment id is a hardcoded constant, not a route param or request field
// — there is no input path of any kind that could change which row this acts
// on, even if the request body or query string attempts to supply one.
//
// Confirmed (read-only, 2026-12-08) to be Staging sandbox test data: the
// linked activity is titled "STK Push Sandbox Test Activity" under the
// "Staging Test Teacher" account, not a real customer transaction.
const APPROVED_PAYMENT_ID = "02ddf69a-932a-4ad3-ae2f-219b0dbf2d21";

// Authenticated exactly like the existing cron routes (app/api/cron/sweep-*):
// a bearer token checked against CRON_SECRET, which is already scoped to
// Preview + this branch only (see Stage 1 of the reconciliation-automation
// work). No new secret is introduced. Fails closed — a missing or mismatched
// secret, or a missing env var, always returns 401.
//
// Reuses reconcilePendingPayment() exactly as-is — the same function the
// real scheduled sweep and the real on-demand student query route both call.
// No reconciliation logic lives here; this only narrows WHICH payment id
// that existing, already-audited function is called with. Its own claim/
// lease logic (claim_payment_for_reconciliation) and the database's
// immutability guard on completed payments (payment_state_machine) are what
// actually prevent duplicate wallet credits — unchanged by this endpoint.
export async function POST(request: Request) {
  const expectedSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  if (!expectedSecret || authHeader !== `Bearer ${expectedSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const admin = createAdminClient();
    const result = await reconcilePendingPayment(admin, APPROVED_PAYMENT_ID);
    return NextResponse.json(result);
  } catch (err) {
    // Never surface the underlying error (could include config/DB detail) —
    // log server-side only, return a generic 500 to the caller.
    console.error("[cron/reconcile-test-payment] reconciliation failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Reconciliation failed." }, { status: 500 });
  }
}
