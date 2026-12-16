import "server-only";
import { SITE_URL } from "@/lib/legal";

// Is this deployment's M-Pesa setup complete and consistent? Answers by setting NAME only: a result never contains
// a value, or any part of one, so it is safe to show to an administrator or write to the logs.

export type MpesaCheckStatus =
  | "ok"
  | "missing" // blank or not set
  | "wrong" // set, but a payment would fail or could never be confirmed
  | "check"; // usable, but not what a live site normally has

export interface MpesaCheck {
  name: string;
  status: MpesaCheckStatus;
  note: string;
}

const CALLBACK_PATH = "/api/mpesa/callback/";
const SANDBOX_SHORTCODE = "174379"; // published by Safaricom for everyone's tests

type Env = Record<string, string | undefined>;

// A Preview gets its confirmations through our Cloudflare relay (cloudflare/mth-staging-callback-relay.js), which sends
// the secret as a header so that it never appears in Vercel's request logs.
export const RELAY_SECRET_HEADER = "x-mpesa-callback-secret";
const RELAY_HOST = "mth-staging-callback-relay.moderntalentshub.workers.dev";

/** The setting that holds the callback secret. Previews have their own, so testing never involves the live one. */
export function callbackSecretName(env: Env = process.env): "MPESA_CALLBACK_SECRET_STAGING" | "MPESA_CALLBACK_SECRET" {
  return env.VERCEL_ENV === "preview" ? "MPESA_CALLBACK_SECRET_STAGING" : "MPESA_CALLBACK_SECRET";
}

export function checkMpesaConfig(env: Env = process.env): MpesaCheck[] {
  const checks: MpesaCheck[] = [];
  const add = (name: string, status: MpesaCheckStatus, note = "") => checks.push({ name, status, note });
  /** The value, or null after reporting why it can't be used. */
  const read = (name: string): string | null => {
    const value = env[name];
    if (!value?.trim()) add(name, "missing", "Blank or not set.");
    else if (value !== value.trim()) add(name, "wrong", "Has a space or line break at the start or end.");
    else return value;
    return null;
  };

  const mode = read("MPESA_ENV");
  const live = mode === "production";
  if (mode) {
    if (live) add("MPESA_ENV", "ok", "Live payments.");
    else if (mode !== "sandbox") add("MPESA_ENV", "wrong", 'Must be "production" or "sandbox".');
    else if (env.VERCEL_ENV === "production") add("MPESA_ENV", "wrong", "Test mode: this live site would enrol students without real money.");
    else add("MPESA_ENV", "ok", "Sandbox (test payments).");
  }

  for (const name of ["MPESA_CONSUMER_KEY", "MPESA_CONSUMER_SECRET"]) if (read(name)) add(name, "ok");

  const shortcode = read("MPESA_SHORTCODE");
  if (shortcode) {
    if (!/^\d{5,7}$/.test(shortcode)) add("MPESA_SHORTCODE", "wrong", "Must be the Paybill number: 5 to 7 digits.");
    else if (live && shortcode === SANDBOX_SHORTCODE) add("MPESA_SHORTCODE", "wrong", "This is the sandbox number, not your Paybill.");
    else add("MPESA_SHORTCODE", "ok");
  }

  const passkey = read("MPESA_PASSKEY");
  if (passkey) {
    if (passkey.length >= 40) add("MPESA_PASSKEY", "ok");
    else add("MPESA_PASSKEY", "check", "Shorter than a Safaricom passkey normally is.");
  }

  const secretName = callbackSecretName(env);
  const secret = read(secretName);
  if (secret) {
    if (!/^[\w-]+$/.test(secret)) add(secretName, "wrong", "May only contain letters, numbers, - and _.");
    else if (secret.length < 32) add(secretName, "check", "Too short to be hard to guess.");
    else add(secretName, "ok");
  }

  const address = read("MPESA_CALLBACK_URL");
  if (address) add("MPESA_CALLBACK_URL", ...checkCallbackUrl(address, env, live));

  if (read("CRON_SECRET")) add("CRON_SECRET", "ok");
  return checks;
}

function checkCallbackUrl(address: string, env: Env, live: boolean): [MpesaCheckStatus, string] {
  const secretName = callbackSecretName(env);
  const secret = env[secretName];
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return ["wrong", "Isn't a web address."];
  }
  if (url.protocol !== "https:") return ["wrong", "Must start with https://."];
  if (!secret || url.pathname.replace(/\/$/, "") !== CALLBACK_PATH + secret) {
    return ["wrong", `Must be the site's address followed by ${CALLBACK_PATH} and exactly the value of ${secretName}.`];
  }
  if (env.VERCEL_ENV === "preview") {
    if (url.host !== RELAY_HOST) return ["wrong", `Must be the relay's address (${RELAY_HOST}): confirmations can't reach a Preview directly.`];
    if (url.search) return ["wrong", "Must not have anything after the secret: the relay adds the bypass itself."];
    return ["ok", "Through the Staging relay."];
  }
  const site = new URL(SITE_URL);
  if (url.host === site.host) return ["ok", "On the live site's address."];
  // The bare domain only forwards to www, and a confirmation can be lost on the way.
  if (`www.${url.host}` === site.host) return ["wrong", `Must use ${site.host}: the address without www forwards elsewhere.`];
  return live ? ["check", `Not on ${site.host}. Make sure this address reaches this site.`] : ["ok", "On a test address."];
}

/** Names of the settings that stop payments: without them a prompt fails, or a payment could never be confirmed. */
export function mpesaConfigProblems(env: Env = process.env): string[] {
  return checkMpesaConfig(env)
    .filter((c) => c.name !== "CRON_SECRET" && (c.status === "missing" || c.status === "wrong"))
    .map((c) => c.name);
}

/** The callback address for one payment, so a confirmation always says which payment it is about. */
export function callbackUrlFor(paymentId: string, base: string = process.env.MPESA_CALLBACK_URL ?? ""): string {
  const url = new URL(base);
  url.pathname = `${url.pathname.replace(/\/$/, "")}/${paymentId}`;
  return url.toString();
}
