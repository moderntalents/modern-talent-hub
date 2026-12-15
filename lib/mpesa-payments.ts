import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeKenyanPhone } from "@/lib/phone";
import { queryStkPushStatus } from "@/lib/mpesa";
import type { Json, MpesaCallbackOutcome } from "@/lib/supabase/types";

type AdminClient = ReturnType<typeof createAdminClient>;

// ============================================================================
// Parsing — turning Daraja's callback shape into plain, typed values. Pure
// and easy to unit-test: no I/O, no database, no fetch.
// ============================================================================

export interface ParsedStkCallback {
  checkoutRequestId: string;
  merchantRequestId?: string;
  resultCode: number;
  resultDesc: string;
  amount: number | null;
  receipt: string | null;
  phone: string | null;
  transactionDate: string | null; // raw Daraja YYYYMMDDHHmmss, Africa/Nairobi local time
}

type CallbackItem = { Name: string; Value: string | number };

/** Returns null for anything that isn't a recognisable Daraja STK callback payload. */
export function parseStkCallback(payload: unknown): ParsedStkCallback | null {
  if (!payload || typeof payload !== "object") return null;
  const stkCallback = (payload as { Body?: { stkCallback?: unknown } }).Body?.stkCallback as
    | {
        CheckoutRequestID?: unknown;
        MerchantRequestID?: unknown;
        ResultCode?: unknown;
        ResultDesc?: unknown;
        CallbackMetadata?: { Item?: CallbackItem[] };
      }
    | undefined;

  if (!stkCallback || typeof stkCallback.CheckoutRequestID !== "string" || !stkCallback.CheckoutRequestID) {
    return null;
  }
  const resultCode = Number(stkCallback.ResultCode);
  if (!Number.isFinite(resultCode)) return null;

  const items: CallbackItem[] = Array.isArray(stkCallback.CallbackMetadata?.Item)
    ? (stkCallback.CallbackMetadata!.Item as CallbackItem[])
    : [];
  const find = (name: string) => items.find((i) => i && i.Name === name)?.Value;

  const rawAmount = find("Amount");
  const rawReceipt = find("MpesaReceiptNumber");
  const rawPhone = find("PhoneNumber");
  const rawDate = find("TransactionDate");

  return {
    checkoutRequestId: stkCallback.CheckoutRequestID,
    merchantRequestId: typeof stkCallback.MerchantRequestID === "string" ? stkCallback.MerchantRequestID : undefined,
    resultCode,
    resultDesc: typeof stkCallback.ResultDesc === "string" ? stkCallback.ResultDesc : "",
    amount: rawAmount === undefined ? null : Number(rawAmount),
    receipt: rawReceipt === undefined ? null : String(rawReceipt),
    phone: rawPhone === undefined ? null : String(rawPhone),
    transactionDate: rawDate === undefined ? null : String(rawDate),
  };
}

/**
 * Daraja's TransactionDate is YYYYMMDDHHmmss in Africa/Nairobi local time
 * (UTC+3), with no timezone marker. Returns null for anything that doesn't
 * match rather than guessing.
 */
export function parseDarajaTimestamp(value: string | null): Date | null {
  if (!value || !/^\d{14}$/.test(value)) return null;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(4, 6));
  const day = Number(value.slice(6, 8));
  const hour = Number(value.slice(8, 10));
  const minute = Number(value.slice(10, 12));
  const second = Number(value.slice(12, 14));
  const utcMs = Date.UTC(year, month - 1, day, hour, minute, second) - 3 * 60 * 60 * 1000;
  const d = new Date(utcMs);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** True when there's nothing to compare (nothing recorded, or nothing in the callback) or the two amounts agree exactly. */
export function amountMatches(expectedAmount: number, callbackAmount: number | null): boolean {
  if (callbackAmount === null || !Number.isFinite(callbackAmount)) return false;
  return Math.abs(callbackAmount - expectedAmount) < 0.005;
}

/** True when there's nothing to compare against, or the two phone numbers agree once normalized. */
export function phoneMatches(expectedPhone: string | null, callbackPhone: string | null): boolean {
  if (!expectedPhone || !callbackPhone) return true; // nothing available to verify against — not a mismatch
  return normalizeKenyanPhone(callbackPhone) === expectedPhone;
}

// ============================================================================
// mpesa_callbacks audit log
// ============================================================================

export async function logCallback(
  admin: AdminClient,
  fields: {
    outcome: MpesaCallbackOutcome;
    outcomeDetail?: string | null;
    parentId?: number | null;
    checkoutRequestId: string;
    merchantRequestId?: string | null;
    resultCode: number | null;
    payload: Json;
    paymentTransactionId?: string | null;
  },
): Promise<number | null> {
  const { data, error } = await admin
    .from("mpesa_callbacks")
    .insert({
      outcome: fields.outcome,
      outcome_detail: fields.outcomeDetail ?? null,
      parent_id: fields.parentId ?? null,
      checkout_request_id: fields.checkoutRequestId,
      merchant_request_id: fields.merchantRequestId ?? null,
      result_code: fields.resultCode,
      payload: fields.payload,
      payment_transaction_id: fields.paymentTransactionId ?? null,
    })
    .select("id")
    .single();

  if (error) {
    // The callback itself is still handled below; losing the audit row is a
    // problem, but it must never stop a real payment from being recorded.
    console.error(`[mpesa] could not write mpesa_callbacks row (outcome=${fields.outcome}):`, error.message);
    return null;
  }
  return (data as { id: number } | null)?.id ?? null;
}

// ============================================================================
// Subscription payments — the Phase 2 hardened callback path.
// ============================================================================

export type CallbackOutcome =
  | "credited"
  | "duplicate"
  | "failed_recorded"
  | "amount_mismatch"
  | "unmatched"
  | "rejected";

/**
 * Applies one Daraja STK callback to `payment_transactions`, end to end:
 * logs it, matches it to a payment by CheckoutRequestID, verifies amount and phone where a value
 * exists to check against, and only then completes the payment — atomically
 * crediting both wallets via the Phase 1 database trigger. Never throws for
 * an ordinary "nothing to do" case (unmatched, duplicate, already final);
 * Daraja still gets a 200 either way so it stops retrying.
 */
export async function applyStkCallback(
  admin: AdminClient,
  parsed: ParsedStkCallback,
  rawPayload: unknown,
): Promise<CallbackOutcome> {
  const parentId = await logCallback(admin, {
    outcome: "received",
    checkoutRequestId: parsed.checkoutRequestId,
    merchantRequestId: parsed.merchantRequestId,
    resultCode: parsed.resultCode,
    payload: rawPayload as Json,
  });

  const logOutcome = (outcome: CallbackOutcome, detail?: string, paymentTransactionId?: string) =>
    logCallback(admin, {
      outcome,
      outcomeDetail: detail,
      parentId,
      checkoutRequestId: parsed.checkoutRequestId,
      merchantRequestId: parsed.merchantRequestId,
      resultCode: parsed.resultCode,
      payload: rawPayload as Json,
      paymentTransactionId,
    });

  const { data: transaction, error: fetchError } = await admin
    .from("payment_transactions")
    .select("id, status, expected_amount, phone")
    .eq("checkout_request_id", parsed.checkoutRequestId)
    .maybeSingle();

  if (fetchError) {
    console.error("[mpesa callback] payment lookup failed:", fetchError.message);
    await logOutcome("rejected", "database lookup failed");
    return "rejected";
  }

  if (!transaction) {
    // Not one of our student payments (for example a retired coach-activation prompt). Nothing to credit.
    await logOutcome("unmatched", "no matching payment_transactions row");
    return "unmatched";
  }

  const row = transaction as { id: string; status: string; expected_amount: number; phone: string | null };

  // Idempotency: anything not still open is a duplicate/replay. A late failure
  // report on an already-`expired` row is informational only — `expired` may
  // legally become only `completed` (Phase 1 state machine), so recording a
  // failure on it would be an illegal transition; treat it the same as a
  // duplicate rather than attempting (and failing) that update.
  const isOpen = row.status === "pending" || row.status === "expired";
  if (!isOpen || (row.status === "expired" && parsed.resultCode !== 0)) {
    await logOutcome("duplicate", `payment already ${row.status}`, row.id);
    return "duplicate";
  }

  if (parsed.resultCode !== 0) {
    const { error } = await admin
      .from("payment_transactions")
      .update({
        status: "failed",
        result_code: parsed.resultCode,
        result_desc: parsed.resultDesc || null,
        callback_received_at: new Date().toISOString(),
      })
      .eq("id", row.id)
      .eq("status", "pending");
    if (error) {
      console.error(`[mpesa callback] could not record failure for payment ${row.id}:`, error.message);
      await logOutcome("rejected", "failure update failed", row.id);
      return "rejected";
    }
    await logOutcome("failed_recorded", parsed.resultDesc, row.id);
    return "failed_recorded";
  }

  // resultCode === 0: Daraja is claiming success. Verify BEFORE crediting
  // anything — a claim of success is not proof of success.
  if (!amountMatches(row.expected_amount, parsed.amount)) {
    const { error } = await admin
      .from("payment_transactions")
      .update({
        status: "review",
        result_code: parsed.resultCode,
        result_desc: `Callback amount ${parsed.amount ?? "missing"} did not match expected ${row.expected_amount}.`,
        callback_amount: parsed.amount,
        callback_received_at: new Date().toISOString(),
      })
      .eq("id", row.id)
      .in("status", ["pending", "expired"]);
    if (error) console.error(`[mpesa callback] could not flag amount mismatch for payment ${row.id}:`, error.message);
    await logOutcome("amount_mismatch", undefined, row.id);
    return "amount_mismatch";
  }

  if (!phoneMatches(row.phone, parsed.phone)) {
    const { error } = await admin
      .from("payment_transactions")
      .update({
        status: "review",
        result_code: parsed.resultCode,
        result_desc: "Callback phone did not match the number the STK prompt was sent to.",
        callback_amount: parsed.amount,
        callback_phone: parsed.phone,
        phone_mismatch: true,
        callback_received_at: new Date().toISOString(),
      })
      .eq("id", row.id)
      .in("status", ["pending", "expired"]);
    if (error) console.error(`[mpesa callback] could not flag phone mismatch for payment ${row.id}:`, error.message);
    await logOutcome("rejected", "callback phone did not match", row.id);
    return "rejected";
  }

  const paidAt = parseDarajaTimestamp(parsed.transactionDate) ?? new Date();

  const { error: completeError } = await admin
    .from("payment_transactions")
    .update({
      status: "completed",
      result_code: 0,
      result_desc: parsed.resultDesc || null,
      confirmed_via: "callback",
      provider_reference: parsed.receipt ?? "",
      callback_amount: parsed.amount,
      callback_phone: parsed.phone,
      merchant_request_id: parsed.merchantRequestId ?? null,
      paid_at: paidAt.toISOString(),
      callback_received_at: new Date().toISOString(),
    })
    .eq("id", row.id)
    .in("status", ["pending", "expired"]);

  if (completeError) {
    // The money really moved (result_code 0, amount and phone verified) but
    // the database write failed — this needs a human, urgently, not a retry
    // that might double-process. Loud and specific on purpose.
    console.error(
      `[mpesa callback] PAID but could not complete payment ${row.id} (${parsed.checkoutRequestId}):`,
      completeError.message,
    );
    await logOutcome("rejected", "completion update failed — needs manual review", row.id);
    return "rejected";
  }

  await logOutcome("credited", undefined, row.id);
  return "credited";
}

// ============================================================================
// STK Query — the server-side mechanism for actively checking a pending
// payment when the callback hasn't (yet) arrived.
// ============================================================================

export type ReconcileOutcome =
  | "already_final"
  | "completed"
  | "failed"
  | "still_pending"
  | "query_unavailable"
  | "already_claimed"
  | "claim_failed"
  | "rejected";

export interface ReconcileResult {
  outcome: ReconcileOutcome;
  status: string;
}

const DEFAULT_RECONCILE_LEASE_MINUTES = 10;

/**
 * Actively queries Daraja for a payment that is still `pending` (or
 * `expired` with no callback ever received) and applies a DEFINITE result.
 * Never completes a payment just because the HTTP query succeeded — only a
 * confirmed Daraja ResultCode 0 does that; `resultCode === null` ("still
 * processing") changes nothing. Bumps `query_attempts` / `last_queried_at`
 * on every real attempt so repeated polling is visible and boundable.
 *
 * Before ever calling Daraja, this takes an atomic, lease-based claim via
 * `claim_payment_for_reconciliation` (see 0027_stk_reconciliation_sweep.sql)
 * so that the scheduled sweep and this same function's existing on-demand
 * caller (the student query route) can never act on the same payment at
 * once. The claim is held for the ENTIRE operation — including the final
 * payment-status/crediting write below — and released only in the `finally`
 * block at the very end, via an opaque UUID fencing token rather than a
 * timestamp (so release can never depend on lossy JS Date round-tripping).
 * A release failure is only ever logged; it can never replace or mask
 * whatever this function is already returning or throwing.
 *
 * Fails CLOSED on the claim itself: if the claim RPC errors for any reason,
 * Daraja is never called (`claim_failed`). If another process already holds
 * a live claim, this returns `already_claimed` without calling Daraja.
 *
 * `queryFn` defaults to the real Daraja call (queryStkPushStatus) and exists
 * as a parameter purely so tests can substitute a controlled fake — ES
 * module exports can't be monkey-patched, so this is the seam instead.
 */
export async function reconcilePendingPayment(
  admin: AdminClient,
  transactionId: string,
  queryFn: (checkoutRequestId: string) => ReturnType<typeof queryStkPushStatus> = queryStkPushStatus,
  leaseMinutes: number = DEFAULT_RECONCILE_LEASE_MINUTES,
): Promise<ReconcileResult> {
  const { data, error } = await admin
    .from("payment_transactions")
    .select("id, status, checkout_request_id, query_attempts")
    .eq("id", transactionId)
    .maybeSingle();

  if (error) {
    console.error(`[mpesa query] lookup failed for payment ${transactionId}:`, error.message);
    return { outcome: "rejected", status: "unknown" };
  }
  if (!data) {
    return { outcome: "rejected", status: "unknown" };
  }

  const row = data as { id: string; status: string; checkout_request_id: string | null; query_attempts: number };

  if (row.status !== "pending" && row.status !== "expired") {
    return { outcome: "already_final", status: row.status };
  }
  if (!row.checkout_request_id) {
    return { outcome: "query_unavailable", status: row.status };
  }

  const { data: claimToken, error: claimError } = await admin.rpc("claim_payment_for_reconciliation", {
    p_payment_id: row.id,
    p_lease_minutes: leaseMinutes,
  });

  if (claimError) {
    console.error(`[mpesa query] claim RPC failed for payment ${transactionId}:`, claimError.message);
    return { outcome: "claim_failed", status: row.status };
  }
  if (!claimToken) {
    // Another process (the sweep, or a concurrent on-demand request) already
    // holds a live, unexpired claim on this payment. Not an error, and not a
    // reason to touch Daraja — whoever holds the claim is already handling it.
    return { outcome: "already_claimed", status: row.status };
  }

  try {
    let result;
    try {
      result = await queryFn(row.checkout_request_id);
    } catch (err) {
      console.error(`[mpesa query] STK query failed for payment ${transactionId}:`, err instanceof Error ? err.message : err);
      await bumpQueryAttempt(admin, row.id, row.query_attempts);
      return { outcome: "query_unavailable", status: row.status };
    }

    await bumpQueryAttempt(admin, row.id, row.query_attempts);

    if (result.resultCode === null) {
      return { outcome: "still_pending", status: row.status };
    }

    // Illegal transition guard, same reasoning as the callback path: an
    // `expired` row may only ever legally become `completed`.
    if (row.status === "expired" && result.resultCode !== 0) {
      return { outcome: "already_final", status: row.status };
    }

    if (result.resultCode !== 0) {
      const { error: failError } = await admin
        .from("payment_transactions")
        .update({ status: "failed", result_code: result.resultCode, result_desc: result.resultDesc || null })
        .eq("id", row.id)
        .eq("status", "pending");
      if (failError) {
        console.error(`[mpesa query] could not record failure for payment ${transactionId}:`, failError.message);
        return { outcome: "rejected", status: row.status };
      }
      return { outcome: "failed", status: "failed" };
    }

    // resultCode === 0: Daraja itself confirms success. Unlike a callback,
    // Daraja's STK query response carries no Amount, phone or receipt number
    // to verify — so this can only ever record *that* Safaricom confirmed it,
    // not the transaction detail a callback would carry. That's recorded via
    // confirmed_via = 'query', which the database itself treats differently
    // (it does not require provider_reference/callback_amount for a
    // query-confirmed completion — see 0013's payment_state_machine()).
    const { error: completeError } = await admin
      .from("payment_transactions")
      .update({
        status: "completed",
        result_code: 0,
        result_desc: result.resultDesc || null,
        confirmed_via: "query",
        merchant_request_id: result.merchantRequestId ?? null,
        paid_at: new Date().toISOString(),
      })
      .eq("id", row.id)
      .in("status", ["pending", "expired"]);

    if (completeError) {
      console.error(`[mpesa query] PAID (per query) but could not complete payment ${transactionId}:`, completeError.message);
      return { outcome: "rejected", status: row.status };
    }

    return { outcome: "completed", status: "completed" };
  } finally {
    // Best-effort release of the claim taken above, by its exact token, so a
    // later legitimate check (sweep or on-demand) isn't blocked for the rest
    // of the lease window. Never throws, never touches the value this
    // function is already returning (or an exception already propagating) —
    // a release failure is logged only. Not required for correctness: if
    // this never runs (a crash), the claim function's own lease-expiry check
    // is what actually guarantees recovery.
    try {
      const { error: releaseError } = await admin.rpc("release_payment_reconciliation_claim", {
        p_payment_id: row.id,
        p_claim_token: claimToken,
      });
      if (releaseError) {
        console.error(`[mpesa query] could not release reconciliation claim for payment ${transactionId}:`, releaseError.message);
      }
    } catch (releaseErr) {
      console.error(
        `[mpesa query] release RPC threw for payment ${transactionId}:`,
        releaseErr instanceof Error ? releaseErr.message : releaseErr,
      );
    }
  }
}

// ============================================================================
// Paying again — what an earlier payment for the same enrolment allows.
// ============================================================================

/** An M-Pesa prompt is long dead by now, so an attempt with no recorded prompt can't still be in progress. */
const UNSENT_PAYMENT_MINUTES = 10;

export type EarlierPayment = { state: "clear" } | { state: "paid"; paymentId: string } | { state: "waiting" } | { state: "review" };

/**
 * Called before a new payment is started. A failed or cancelled payment is final and never in the way. One that
 * is still open is settled with Daraja first, because the student may have paid without us hearing about it;
 * until the answer is known a second prompt could charge them twice, so the state is "waiting".
 */
export async function settleEarlierPayment(
  admin: AdminClient,
  subscriptionId: string,
  queryFn: (checkoutRequestId: string) => ReturnType<typeof queryStkPushStatus> = queryStkPushStatus,
): Promise<EarlierPayment> {
  const { data, error } = await admin
    .from("payment_transactions")
    .select("id, status, checkout_request_id, created_at")
    .eq("subscription_id", subscriptionId)
    .in("status", ["pending", "review"]);
  if (error || !data) throw new Error(`Could not check earlier payments: ${error?.message ?? "no data"}`);

  // Under review means M-Pesa reported money taken, but the details didn't match.
  if (data.some((p) => p.status === "review")) return { state: "review" };
  const open = data[0]; // the database allows only one pending payment per enrolment
  if (!open) return { state: "clear" };

  if (!open.checkout_request_id) {
    // Starting it was interrupted, so there is nothing to ask Daraja about.
    if (Date.now() - new Date(open.created_at).getTime() < UNSENT_PAYMENT_MINUTES * 60_000) return { state: "waiting" };
    const { error: expireError } = await admin
      .from("payment_transactions")
      .update({ status: "expired", result_desc: "No M-Pesa prompt was recorded for this attempt." })
      .eq("id", open.id)
      .eq("status", "pending");
    if (expireError) throw new Error(`Could not close unsent payment ${open.id}: ${expireError.message}`);
    return { state: "clear" };
  }

  const { status } = await reconcilePendingPayment(admin, open.id, queryFn);
  if (status === "completed") return { state: "paid", paymentId: open.id };
  if (status === "failed" || status === "cancelled") return { state: "clear" };
  return { state: status === "review" ? "review" : "waiting" };
}

async function bumpQueryAttempt(admin: AdminClient, id: string, currentAttempts: number): Promise<void> {
  const { error } = await admin
    .from("payment_transactions")
    .update({ last_queried_at: new Date().toISOString(), query_attempts: currentAttempts + 1 })
    .eq("id", id);
  if (error) {
    console.error(`[mpesa query] could not record query attempt for payment ${id}:`, error.message);
  }
}

// ============================================================================
// Scheduled sweep — finds stale pending/expired STK payments and reconciles
// each one via the same reconcilePendingPayment() the on-demand route uses.
// No reconciliation logic lives here; this only finds candidates and shares
// the single reconciliation path (and its claim/lease protection) with it.
// ============================================================================

export interface StkSweepResult {
  paymentId: string;
  outcome: ReconcileOutcome;
}

/**
 * Finds `pending`/`expired` payments created more than `staleMinutes` ago
 * and reconciles each one. Mirrors sweepStaleProcessingWithdrawals's own
 * technique exactly: a plain `.in("status", [...])` select (no `.lt()` or
 * `.or()` needed on the query builder), then plain-JS instant comparison on
 * `created_at` to decide staleness — see lib/mpesa-withdrawals.ts for why
 * comparing timestamps with `>` directly, rather than as actual instants,
 * is unreliable.
 *
 * Concurrency safety does not come from anything in this function — it
 * comes entirely from reconcilePendingPayment()'s own claim/lease, which
 * this function relies on exactly as the on-demand route does. Two
 * concurrent sweep runs (or a sweep run overlapping an on-demand request)
 * calling this for the same payment will have exactly one of them proceed;
 * the other receives `already_claimed`.
 */
export async function sweepStalePendingStkPayments(
  admin: AdminClient,
  options: { staleMinutes: number; leaseMinutes?: number },
): Promise<StkSweepResult[]> {
  const cutoffMs = Date.now() - options.staleMinutes * 60_000;

  const { data: candidates, error } = await admin
    .from("payment_transactions")
    .select("id, created_at")
    .in("status", ["pending", "expired"]);

  if (error || !candidates) {
    if (error) console.error("[mpesa sweep] could not list pending/expired payments:", error.message);
    return [];
  }

  const results: StkSweepResult[] = [];
  for (const c of candidates as { id: string; created_at: string }[]) {
    if (new Date(c.created_at).getTime() > cutoffMs) continue; // not stale yet

    const result = await reconcilePendingPayment(admin, c.id, undefined, options.leaseMinutes);
    results.push({ paymentId: c.id, outcome: result.outcome });
  }
  return results;
}
