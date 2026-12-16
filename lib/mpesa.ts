import "server-only";
import { callbackUrlFor } from "@/lib/mpesa-config";

// Safaricom Daraja API integration (M-Pesa). This performs REAL calls to
// Safaricom's servers — there is no simulated/fake success path. Until the
// environment variables below are set, every function here throws a clear
// "not configured" error instead of pretending a payment succeeded.
//
// Required env vars (see .env.example):
//   MPESA_ENV                 "sandbox" | "production"
//   MPESA_CONSUMER_KEY
//   MPESA_CONSUMER_SECRET
//   MPESA_SHORTCODE            Paybill number (CustomerPayBillOnline only — see README)
//   MPESA_PASSKEY              Lipa Na M-Pesa Online passkey
//   MPESA_CALLBACK_URL         Public HTTPS URL to /api/mpesa/callback/<secret>
//
// Get these from https://developer.safaricom.co.ke after registering an app
// and (for production) an approved Paybill with Safaricom.
//
// Everything here fails CLOSED: a missing setting, an out-of-range amount, a
// malformed phone number, or a slow/unreachable Daraja never falls back to a
// "probably fine" guess — it throws, and the caller must treat that as "no
// payment happened."

// Daraja's own field limits for the STK Push request. Both are display text
// shown to the payer / merchant — not the amount or the parties — but a
// value that's too long is REJECTED by Daraja outright, so callers must stay
// within them.
export const ACCOUNT_REFERENCE_MAX_LENGTH = 12;
export const TRANSACTION_DESC_MAX_LENGTH = 13;

// Whole Kenyan shillings only: Daraja's Amount field for STK Push takes no
// decimals, and 250,000 is Safaricom's per-transaction cap.
export const MIN_PAYMENT_AMOUNT_KES = 1;
export const MAX_PAYMENT_AMOUNT_KES = 250_000;

const TOKEN_TIMEOUT_MS = 15_000;
const STK_PUSH_TIMEOUT_MS = 20_000;
const STK_QUERY_TIMEOUT_MS = 15_000;

const KENYAN_MSISDN = /^254[17][0-9]{8}$/;

function baseUrl() {
  return process.env.MPESA_ENV === "production"
    ? "https://api.safaricom.co.ke"
    : "https://sandbox.safaricom.co.ke";
}

export function isMpesaConfigured() {
  return Boolean(
    process.env.MPESA_CONSUMER_KEY &&
      process.env.MPESA_CONSUMER_SECRET &&
      process.env.MPESA_SHORTCODE &&
      process.env.MPESA_PASSKEY &&
      process.env.MPESA_CALLBACK_URL,
  );
}

function requireConfigured() {
  if (!isMpesaConfigured()) {
    throw new Error(
      "M-Pesa is not configured on this deployment. Set MPESA_CONSUMER_KEY, " +
        "MPESA_CONSUMER_SECRET, MPESA_SHORTCODE, MPESA_PASSKEY and MPESA_CALLBACK_URL.",
    );
  }
}

/**
 * Whole shillings, 1..250,000 — Daraja's own limits for a single STK Push.
 * Throws on anything else (fractional, zero, negative, NaN, above the cap)
 * rather than rounding or clamping: a coerced amount is a silently WRONG
 * amount, and this is money.
 */
export function validatePaymentAmount(amount: unknown): number {
  const n = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(n)) {
    throw new Error("Payment amount is invalid.");
  }
  if (!Number.isInteger(n)) {
    throw new Error("Payment amount must be a whole number of shillings (no cents).");
  }
  if (n < MIN_PAYMENT_AMOUNT_KES || n > MAX_PAYMENT_AMOUNT_KES) {
    throw new Error(
      `Payment amount must be between KES ${MIN_PAYMENT_AMOUNT_KES} and KES ${MAX_PAYMENT_AMOUNT_KES}.`,
    );
  }
  return n;
}

/** 2547XXXXXXXX / 2541XXXXXXXX only — the exact shape Daraja's PartyA/PhoneNumber require. */
export function isValidMsisdn(phone: string): boolean {
  return KENYAN_MSISDN.test(phone);
}

// Wraps a fetch call so a slow/unreachable Daraja fails clearly and quickly
// instead of hanging the request indefinitely, and never lets a raw network
// error (which can include request internals) reach the caller unfiltered.
async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number, what: string): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new Error(`M-Pesa ${what} timed out.`);
    }
    throw new Error(`M-Pesa ${what} failed: could not reach Safaricom.`);
  }
}

/** Proves the consumer key and secret work, by signing in to Safaricom. Sends no prompt and moves no money. */
export async function testMpesaSignIn(): Promise<void> {
  await getAccessToken();
}

async function getAccessToken(): Promise<string> {
  requireConfigured();
  const credentials = Buffer.from(
    `${process.env.MPESA_CONSUMER_KEY}:${process.env.MPESA_CONSUMER_SECRET}`,
  ).toString("base64");

  const res = await fetchWithTimeout(
    `${baseUrl()}/oauth/v1/generate?grant_type=client_credentials`,
    { headers: { Authorization: `Basic ${credentials}` }, cache: "no-store" },
    TOKEN_TIMEOUT_MS,
    "authentication",
  );

  if (!res.ok) {
    // Deliberately no response body in this message: Daraja's OAuth error
    // payloads can echo back request details, and this must never leak
    // anywhere near the consumer key/secret used to obtain the token.
    throw new Error(`Failed to obtain M-Pesa access token (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error("M-Pesa authentication succeeded but returned no access token.");
  }
  return data.access_token;
}

/** YYYYMMDDHHmmss in Kenyan time, whatever time zone the server runs in (Vercel runs in UTC). */
function timestamp(): string {
  return new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().replace(/\D/g, "").slice(0, 14);
}

function password(ts: string): string {
  return Buffer.from(`${process.env.MPESA_SHORTCODE}${process.env.MPESA_PASSKEY}${ts}`).toString("base64");
}

/**
 * We asked Safaricom to send the prompt but got no clear answer, so it may be on the payer's phone. The payment
 * must stay open: calling it failed would let a second prompt go out while the first can still be paid.
 */
export class StkAmbiguousError extends Error {}

// Safaricom's own wording can repeat what we sent it, including the callback address and the secrets in it. So its
// text stops in this file: everything outside gets our wording and, at most, a code made only of numbers.

/** The first value that is a plain Safaricom code such as "1" or "400.002.02"; anything else is "unknown". */
export function safeProviderCode(...values: unknown[]): string {
  const code = values.find((v) => (typeof v === "string" || typeof v === "number") && /^\d{1,6}(\.\d{1,6}){0,3}$/.test(String(v)));
  return code === undefined ? "unknown" : String(code);
}

const RESULT_TEXT: Record<number, string> = {
  0: "M-Pesa confirmed the payment.",
  1: "The payer's M-Pesa balance was too low.",
  1019: "The payment request expired.",
  1032: "The payer cancelled the request.",
  1037: "The payer's phone could not be reached, or the request timed out.",
  2001: "The wrong M-Pesa PIN was entered.",
};
/** What a payment's result code means, in our words. */
export function describeResult(resultCode: number): string {
  return RESULT_TEXT[resultCode] ?? `M-Pesa reported result code ${safeProviderCode(resultCode)}.`;
}

export interface StkPushResult {
  merchantRequestId: string;
  checkoutRequestId: string;
}

/**
 * Initiates a real Lipa Na M-Pesa Online (STK Push) prompt on the payer's
 * phone, as a PayBill payment (CustomerPayBillOnline — not Buy Goods/Till).
 * Validates everything Daraja would otherwise silently reject or (worse)
 * accept with the wrong meaning: a fractional/out-of-range amount, a
 * malformed phone number, or an AccountReference/TransactionDesc that's too
 * long for the field Daraja gives it.
 */
export async function initiateStkPush(params: {
  phoneNumber: string; // format 2547XXXXXXXX
  amount: number;
  accountReference: string;
  transactionDesc: string;
  /** Our payment id. It goes into the callback address, so a confirmation finds its payment even if the reply here is lost. */
  paymentId?: string;
}): Promise<StkPushResult> {
  requireConfigured();

  const amount = validatePaymentAmount(params.amount);

  if (!isValidMsisdn(params.phoneNumber)) {
    throw new Error("Phone number must be a valid Kenyan M-Pesa number (2547XXXXXXXX or 2541XXXXXXXX).");
  }

  if (!params.accountReference || params.accountReference.length > ACCOUNT_REFERENCE_MAX_LENGTH) {
    throw new Error(`AccountReference must be 1-${ACCOUNT_REFERENCE_MAX_LENGTH} characters for Daraja.`);
  }
  if (!params.transactionDesc || params.transactionDesc.length > TRANSACTION_DESC_MAX_LENGTH) {
    throw new Error(`TransactionDesc must be 1-${TRANSACTION_DESC_MAX_LENGTH} characters for Daraja.`);
  }

  const token = await getAccessToken();
  const ts = timestamp();

  const send = fetchWithTimeout(
    `${baseUrl()}/mpesa/stkpush/v1/processrequest`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        BusinessShortCode: process.env.MPESA_SHORTCODE,
        Password: password(ts),
        Timestamp: ts,
        TransactionType: "CustomerPayBillOnline",
        Amount: amount,
        PartyA: params.phoneNumber,
        PartyB: process.env.MPESA_SHORTCODE,
        PhoneNumber: params.phoneNumber,
        CallBackURL: params.paymentId ? callbackUrlFor(params.paymentId) : process.env.MPESA_CALLBACK_URL,
        AccountReference: params.accountReference,
        TransactionDesc: params.transactionDesc,
      }),
    },
    STK_PUSH_TIMEOUT_MS,
    "STK push",
  );
  const res = await send.catch((err: Error) => {
    throw new StkAmbiguousError(err.message);
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.ResponseCode !== "0") {
    // Only an answer that says what went wrong is a refusal.
    const refused = data?.errorMessage || data?.ResponseDescription;
    const code = safeProviderCode(data?.errorCode, data?.ResponseCode);
    throw refused
      ? new Error(`M-Pesa refused the payment request (HTTP ${res.status}, code ${code}).`)
      : new StkAmbiguousError(`M-Pesa gave no clear answer to the payment request (HTTP ${res.status}, code ${code}).`);
  }
  if (!data.CheckoutRequestID) throw new StkAmbiguousError("STK push was accepted without a CheckoutRequestID.");

  return {
    merchantRequestId: data.MerchantRequestID,
    checkoutRequestId: data.CheckoutRequestID,
  };
}

export interface StkQueryResult {
  merchantRequestId?: string;
  checkoutRequestId: string;
  /**
   * null means Daraja reports the transaction is still being processed — NOT
   * a result. Only 0 (success) or a non-zero code (a real, final failure —
   * cancelled, timed out, insufficient funds, etc.) is an actual outcome.
   */
  resultCode: number | null;
  /** Our wording, never Safaricom's. */
  resultDesc: string;
}

// Daraja returns HTTP 500 with this errorCode while an STK push is still
// mid-flight (the payer hasn't answered the prompt yet). That is NOT a query
// failure — it's the expected shape of "no result yet."
const STILL_PROCESSING_ERROR_CODE = "500.001.1001";
// The same thing reported as a normal answer instead of an error.
const STILL_PROCESSING_RESULT_CODE = 4999;

/**
 * Actively asks Daraja for the real outcome of a previously-sent STK Push,
 * by CheckoutRequestID — for when the payer answered the prompt but our
 * callback never arrived (a lost webhook, not a decision either way).
 *
 * Returning successfully from this function means Daraja was reachable and
 * answered — it does NOT by itself mean the payment succeeded. Callers must
 * check `resultCode === 0` before treating the payment as paid, and must
 * treat `resultCode === null` as "still nothing to report," not as failure.
 */
export async function queryStkPushStatus(checkoutRequestId: string): Promise<StkQueryResult> {
  requireConfigured();
  if (!checkoutRequestId) {
    throw new Error("checkoutRequestId is required for an STK status query.");
  }

  const token = await getAccessToken();
  const ts = timestamp();

  const res = await fetchWithTimeout(
    `${baseUrl()}/mpesa/stkpushquery/v1/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        BusinessShortCode: process.env.MPESA_SHORTCODE,
        Password: password(ts),
        Timestamp: ts,
        CheckoutRequestID: checkoutRequestId,
      }),
    },
    STK_QUERY_TIMEOUT_MS,
    "STK status query",
  );

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    // The same code is also used for "Wrong credentials", which is a setup fault and not an answer about the payment.
    if (data?.errorCode === STILL_PROCESSING_ERROR_CODE && /process|^$/i.test(data.errorMessage ?? "")) {
      return { checkoutRequestId, resultCode: null, resultDesc: "still processing" };
    }
    throw new Error(`M-Pesa STK status query failed (HTTP ${res.status}, code ${safeProviderCode(data?.errorCode)}).`);
  }
  if (!data) {
    throw new Error("M-Pesa STK status query returned an unreadable response.");
  }

  const code = data.ResultCode === undefined || data.ResultCode === null || data.ResultCode === "" ? NaN : Number(data.ResultCode);
  const resultCode = Number.isFinite(code) && code !== STILL_PROCESSING_RESULT_CODE ? code : null;
  return {
    merchantRequestId: typeof data.MerchantRequestID === "string" ? data.MerchantRequestID : undefined,
    checkoutRequestId: typeof data.CheckoutRequestID === "string" ? data.CheckoutRequestID : checkoutRequestId,
    resultCode,
    resultDesc: resultCode === null ? "still processing" : describeResult(resultCode),
  };
}

const B2C_TIMEOUT_MS = 20_000;

// B2C needs credentials beyond the PayBill STK ones above: Safaricom issues these
// separately, only once a Paybill has B2C enabled (a distinct production application
// review from plain collections). See .env.example for how to obtain them.
export function isB2CConfigured() {
  return Boolean(
    isMpesaConfigured() &&
      process.env.MPESA_INITIATOR_NAME &&
      process.env.MPESA_SECURITY_CREDENTIAL &&
      process.env.MPESA_B2C_RESULT_URL &&
      process.env.MPESA_B2C_TIMEOUT_URL,
  );
}

function requireB2CConfigured() {
  if (!isB2CConfigured()) {
    throw new Error(
      "M-Pesa B2C payouts are not configured on this deployment. Set MPESA_INITIATOR_NAME, " +
        "MPESA_SECURITY_CREDENTIAL, MPESA_B2C_RESULT_URL and MPESA_B2C_TIMEOUT_URL (in addition " +
        "to the base MPESA_* settings).",
    );
  }
}

export interface B2CPayoutResult {
  conversationId: string;
  originatorConversationId: string;
}

/**
 * Thrown when we cannot determine whether Safaricom actually received a B2C
 * request — a network error or timeout calling the paymentrequest endpoint
 * itself, or a response we can't confidently interpret as a clean
 * rejection. This is deliberately distinct from a plain Error (which means
 * Daraja definitely, synchronously rejected the request): the caller must
 * NOT treat an ambiguous failure the same as a confirmed one — see
 * lib/mpesa-withdrawals.ts's mark_attempt_ambiguous() path. Getting a
 * B2CAmbiguousError must never result in crediting the wallet back, because
 * the payout may genuinely be in flight at Safaricom.
 */
export class B2CAmbiguousError extends Error {}

/**
 * Business-to-Customer payout (coach withdrawal to M-Pesa).
 *
 * Returns once Daraja has ACCEPTED the request for processing — this is not
 * proof the coach received the money. The actual outcome (success or
 * failure) only ever arrives via the B2C result callback
 * (app/api/mpesa/b2c-callback/[secret]/route.ts); nothing here marks a
 * withdrawal completed.
 */
export async function initiateB2CPayout(params: {
  phoneNumber: string; // format 2547XXXXXXXX
  amount: number;
  remarks: string;
  originatorConversationId: string; // our own idempotency key for this attempt
}): Promise<B2CPayoutResult> {
  requireB2CConfigured();

  const amount = validatePaymentAmount(params.amount);

  if (!isValidMsisdn(params.phoneNumber)) {
    throw new Error("Phone number must be a valid Kenyan M-Pesa number (2547XXXXXXXX or 2541XXXXXXXX).");
  }
  if (!params.originatorConversationId) {
    throw new Error("originatorConversationId is required for a B2C payout.");
  }

  // A failure obtaining a token means we never even attempted to send the payout —
  // that's a plain, confident failure, not an ambiguous one.
  const token = await getAccessToken();

  let res: Response;
  try {
    res = await fetch(`${baseUrl()}/mpesa/b2c/v3/paymentrequest`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        OriginatorConversationID: params.originatorConversationId,
        InitiatorName: process.env.MPESA_INITIATOR_NAME,
        SecurityCredential: process.env.MPESA_SECURITY_CREDENTIAL,
        CommandID: "BusinessPayment",
        Amount: amount,
        PartyA: process.env.MPESA_SHORTCODE,
        PartyB: params.phoneNumber,
        Remarks: params.remarks.slice(0, 100),
        QueueTimeOutURL: process.env.MPESA_B2C_TIMEOUT_URL,
        ResultURL: process.env.MPESA_B2C_RESULT_URL,
        Occasion: "",
      }),
      signal: AbortSignal.timeout(B2C_TIMEOUT_MS),
    });
  } catch (err) {
    // No response at all — a timeout or network failure calling the B2C endpoint
    // itself. We genuinely do not know whether Safaricom received this request.
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new B2CAmbiguousError(`M-Pesa B2C payout ${timedOut ? "timed out" : "failed: could not reach Safaricom"}.`);
  }

  const data = await res.json().catch(() => null);

  // A well-formed response with an explicit, non-zero ResponseCode is Daraja
  // affirmatively saying no — safe to treat as a confirmed, final rejection.
  if (res.ok && data && typeof data.ResponseCode === "string") {
    if (data.ResponseCode === "0") {
      return {
        conversationId: data.ConversationID,
        originatorConversationId: data.OriginatorConversationID,
      };
    }
    // Never Daraja's own text: it can echo request details, and SecurityCredential must
    // never surface in a log or an error message a caller might display.
    throw new Error(`M-Pesa refused the payout request (code ${safeProviderCode(data.errorCode, data.ResponseCode)}).`);
  }

  // An HTTP-level error, or a response we can't confidently interpret — Safaricom
  // responded, but not in a way we can safely read as "definitely nothing was
  // queued." Ambiguous, not a confirmed rejection.
  throw new B2CAmbiguousError(
    `B2C payout request returned an unreadable response (HTTP ${res.status}, code ${safeProviderCode(data?.errorCode, data?.ResponseCode)}).`,
  );
}
