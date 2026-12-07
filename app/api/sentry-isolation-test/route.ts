import { NextResponse } from "next/server";
import { captureCriticalPaymentAlert } from "@/lib/sentry-alert";

// TEMPORARY, TEST-ONLY ROUTE — not part of the app, not linked from any UI.
// Exists solely to verify captureCriticalPaymentAlert() delivers to Sentry
// without going through applyStkCallback() or touching any payment data.
// No payment record, STK push, or database write happens here.
//
// To be deleted immediately after the isolation test is confirmed — see the
// MTH Sentry integration verification task this was added for.
export async function GET() {
  await captureCriticalPaymentAlert(
    "MTH Sentry isolation test — synthetic, no payment involved (temporary debug route)",
  );
  return NextResponse.json({ ok: true, note: "synthetic Sentry test message sent (if SENTRY_DSN is configured)" });
}
