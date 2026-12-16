// MTH Staging: passes Safaricom's payment confirmations on to the Staging Preview (Cloudflare Worker
// "mth-staging-callback-relay"). Vercel writes every request address to its logs, so the two secrets the Preview needs
// travel as headers, and the forwarded address holds only the payment's id.
//
// Secrets (Worker > Settings > Variables and Secrets, type "Secret"; never in this file):
//   CALLBACK_PATH         /api/mpesa/callback/<64 hex characters>, ending in the value of MPESA_CALLBACK_SECRET_STAGING
//                         in Vercel (Preview)
//   VERCEL_BYPASS_SECRET  Vercel's "Protection Bypass for Automation" value for modern-talent-hub-eeo5
//
// Known risks, not solved by this file:
// - Safaricom can't send headers, so the address it calls has to contain the callback secret. Safaricom sees it, and
//   so can anyone who can read logs of that address. Whoever has it can send the Preview a false "paid" message for a
//   test payment. It gives no access to the live site, which has its own secret, or to the bypass value.
// - Cloudflare's invocation logs record that address. On 16 December 2026 they were on and kept in the dashboard
//   (Settings > Observability > Logs > "Include Invocation logs"). Turn them off before testing; if the secret may
//   already have been logged, replace it here and in Vercel (Preview).

const DESTINATION = "https://modern-talent-hub-eeo5-git-relea-6e6ec8-modern-talents-projects.vercel.app"; // Preview of release/mpesa-completion
const FORWARD_PATH = "/api/mpesa/callback/via-relay";
const CALLBACK_PATH_PATTERN = /^\/api\/mpesa\/callback\/[0-9a-f]{64}$/;
const PAYMENT_ID_PATTERN = /^\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const MAX_BODY_BYTES = 64 * 1024;
const TIMEOUT_MS = 10_000;

const relay = {
  async fetch(request, env) {
    const callbackPath = env.CALLBACK_PATH ?? "";
    if (!CALLBACK_PATH_PATTERN.test(callbackPath) || !env.VERCEL_BYPASS_SECRET) {
      log("misconfigured");
      return new Response("Relay misconfigured.", { status: 500 });
    }

    const url = new URL(request.url);
    const payment = url.pathname.slice(callbackPath.length); // "" or "/<payment id>"
    if (
      request.method !== "POST" ||
      url.search !== "" ||
      !url.pathname.startsWith(callbackPath) ||
      (payment !== "" && !PAYMENT_ID_PATTERN.test(payment))
    ) {
      return new Response("Not found.", { status: 404 });
    }

    const signal = AbortSignal.timeout(TIMEOUT_MS);
    try {
      const body = await readBody(request, signal);
      if (!body) return new Response("Payload too large.", { status: 413 });

      const response = await fetch(DESTINATION + FORWARD_PATH + payment, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-vercel-protection-bypass": env.VERCEL_BYPASS_SECRET,
          "x-mpesa-callback-secret": callbackPath.slice(callbackPath.lastIndexOf("/") + 1),
        },
        body,
        redirect: "manual", // the headers never follow a redirect to another address
        signal,
      });
      // Anything but the site's own "accepted" (a login page, a redirect, an error) means it was not delivered.
      const accepted = response.status === 200 && (await response.json())?.ResultCode === 0;
      log(accepted ? "delivered" : "not_accepted", response.status);
      if (accepted) return Response.json({ ResultCode: 0, ResultDesc: "Accepted" });
    } catch {
      log("failed"); // no details: an error message can contain an address
    }
    return new Response("Upstream unavailable.", { status: 502 });
  },
};

export default relay;

function log(event, status) {
  console.log(JSON.stringify({ event, status }));
}

/** The body exactly as received, or null if it is too large. */
async function readBody(request, signal) {
  const chunks = [];
  let size = 0;
  const reader = request.body?.getReader();
  const stop = () => reader?.cancel().catch(() => {});
  signal.addEventListener("abort", stop);
  while (reader) {
    const { done, value } = await reader.read();
    signal.throwIfAborted(); // a cancelled read looks finished
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      stop();
      return null;
    }
    chunks.push(value);
  }
  signal.removeEventListener("abort", stop);
  return new Blob(chunks).arrayBuffer();
}
