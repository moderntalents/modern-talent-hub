import "server-only";

// A single-purpose wrapper around Sentry, used only for the critical
// "PAID but could not complete payment" alert in lib/mpesa-payments.ts.
// Kept separate so that file only ever gains one new import and one new
// call, and so nothing here ever runs unless SENTRY_DSN is configured.
//
// Callers must pass a message that already excludes phone numbers,
// amounts, and raw callback payloads — this function does not sanitize
// its input, it only decides whether to send it.
export async function captureCriticalPaymentAlert(message: string): Promise<void> {
  if (!process.env.SENTRY_DSN) return;

  try {
    const Sentry = await import("@sentry/nextjs");
    Sentry.captureMessage(message, "error");
  } catch {
    // Alerting must never be able to break payment processing. If Sentry
    // itself fails to load or send, swallow it — the existing
    // console.error() right next to every call site is the backstop.
  }
}
