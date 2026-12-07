// Minimal Sentry bootstrap — exists only so the single, narrowly-scoped
// alert in lib/mpesa-payments.ts (critical payment-completion failures)
// has somewhere to go. No tracing, no session replay, no source-map
// upload, no DSN in source: everything is off until SENTRY_DSN is set
// as an environment variable (not done by this change — see the report).
//
// If SENTRY_DSN is unset, Sentry.init() is simply never called and every
// Sentry.captureMessage() call elsewhere in the app is a documented no-op.

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.SENTRY_DSN) {
    const Sentry = await import("@sentry/nextjs");
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      tracesSampleRate: 0,
      // No session replay, no performance tracing — this integration exists
      // solely to deliver one specific alert message, not general APM.
    });
  }
}
