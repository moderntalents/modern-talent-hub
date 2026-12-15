import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sweepStalePendingStkPayments } from "@/lib/mpesa-payments";

// Invokes the existing, already-audited reconciliation path
// (lib/mpesa-payments.ts: sweepStalePendingStkPayments -> reconcilePendingPayment)
// — no reconciliation logic lives here. reconcilePendingPayment() itself takes
// an atomic, lease-based claim (claim_payment_for_reconciliation /
// release_payment_reconciliation_claim, see 0027_stk_reconciliation_sweep.sql)
// before ever calling Daraja, and that same function is also what the
// on-demand student query route calls — so this sweep and that route can
// never act on the same payment at once.
//
// POST because this performs a state change (claims + reconciles rows), not
// a read. Authenticated the same way the existing stale-withdrawal sweep
// route is: a bearer token checked against CRON_SECRET. Fails closed — a
// missing or mismatched secret, or a missing env var, always returns 401 for
// the same reason as anyone else's. No Vercel cron schedule is configured
// for this route; it is invoked manually/for testing until that's a
// separate, approved decision.
export async function POST(request: Request) {
  const expectedSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  if (!expectedSecret || authHeader !== `Bearer ${expectedSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const admin = createAdminClient();
    const results = await sweepStalePendingStkPayments(admin, {
      staleMinutes: 30,
      leaseMinutes: 10,
    });

    return NextResponse.json({
      candidates: results.length,
      completed: results.filter((r) => r.outcome === "completed").length,
      failed: results.filter((r) => r.outcome === "failed").length,
    });
  } catch (err) {
    // Never surface the underlying error (could include config/DB detail) —
    // log server-side only, return a generic 500 to the caller.
    console.error("[cron/sweep-stale-stk-payments] sweep failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Reconciliation sweep failed." }, { status: 500 });
  }
}
