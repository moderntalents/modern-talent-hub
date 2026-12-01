import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sweepStaleProcessingWithdrawals } from "@/lib/mpesa-withdrawals";

// Invokes the existing, already-audited reconciliation sweep
// (lib/mpesa-withdrawals.ts: sweepStaleProcessingWithdrawals) — no
// reconciliation logic lives here. That function only ever moves a
// `processing` withdrawal to `review` via claim_withdrawal_for_reconciliation
// / sweep_withdrawal_to_review (DB-level lease + idempotency guards); it never
// touches wallet_balance or wallet_ledger directly, and elapsed time alone is
// never treated as evidence of failure there.
//
// POST because this performs a state change (claims + sweeps rows), not a
// read. Authenticated the same way Vercel's own Cron Jobs authenticate: a
// bearer token checked against CRON_SECRET. Fails closed — a missing or
// mismatched secret, or a missing env var, always returns 401 for the same
// reason as anyone else's. No Vercel cron schedule is configured for this
// route; it is invoked manually/for testing until that's a separate, approved
// decision.
export async function POST(request: Request) {
  const expectedSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  if (!expectedSecret || authHeader !== `Bearer ${expectedSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const admin = createAdminClient();
    const results = await sweepStaleProcessingWithdrawals(admin, {
      staleMinutes: 30,
      leaseMinutes: 10,
      actorId: null,
    });

    return NextResponse.json({
      candidates: results.length,
      swept: results.filter((r) => r.swept).length,
    });
  } catch (err) {
    // Never surface the underlying error (could include config/DB detail) —
    // log server-side only, return a generic 500 to the caller.
    console.error("[cron/sweep-stale-withdrawals] sweep failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Reconciliation sweep failed." }, { status: 500 });
  }
}
