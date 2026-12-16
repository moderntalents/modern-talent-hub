import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeKenyanPhone } from "@/lib/phone";
import { describeResult, queryStkPushStatus } from "@/lib/mpesa";
import type {
  ConfirmedVia,
  Database,
  Json,
  MpesaCallbackOutcome,
  PaymentReviewReason,
  TransactionStatus,
} from "@/lib/supabase/types";

type AdminClient = ReturnType<typeof createAdminClient>;

// ============================================================================
// Parsing — turning Daraja's callback shape into plain, typed values. Pure
// and easy to unit-test: no I/O, no database, no fetch.
// ============================================================================

export interface ParsedStkCallback {
  checkoutRequestId: string;
  merchantRequestId?: string;
  resultCode: number;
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

/**
 * Compares the number M-Pesa reports with the one the prompt was sent to. M-Pesa may hide part of it
 * ("0722000***", "2547****0000"), so only the digits it shows are compared: they must agree, and the rest is
 * unknown. A value that shows nothing usable (no digits, or a code in place of the number) is the same as no
 * number at all. That is safe because the number is only a cross-check: the payment is found by its own request
 * id or private address, and the amount must match exactly.
 */
export function phoneMatches(expectedPhone: string | null, callbackPhone: string | null): boolean {
  if (!expectedPhone || !callbackPhone) return true;
  const reported = callbackPhone.replace(/[\s+()-]/g, "");
  if (/^\d+$/.test(reported)) return normalizeKenyanPhone(reported) === expectedPhone;
  if (!/^[\d*x•#.]+$/i.test(reported)) return true;

  const shown = reported.replace(/\D/g, "*").replace(/^0/, "254").replace(/^(?=[17])/, "254");
  if (shown.length === expectedPhone.length) {
    return [...shown].every((c, i) => c === "*" || c === expectedPhone[i]);
  }
  // Hidden part written shorter or longer than it is: the visible start and end must still agree.
  const start = shown.slice(0, shown.indexOf("*"));
  const end = shown.slice(shown.lastIndexOf("*") + 1);
  return expectedPhone.startsWith(start) && expectedPhone.endsWith(end);
}

// ============================================================================
// mpesa_callbacks audit log
// ============================================================================

/** The callback as Safaricom sent it, except its free text, which is replaced by what the result code means. */
function withoutProviderText(payload: Json): Json {
  const stkCallback = (payload as { Body?: { stkCallback?: Record<string, Json> } } | null)?.Body?.stkCallback;
  if (!stkCallback || stkCallback.ResultDesc === undefined) return payload;
  return {
    ...(payload as Record<string, Json>),
    Body: { ...(payload as { Body: Record<string, Json> }).Body, stkCallback: { ...stkCallback, ResultDesc: describeResult(Number(stkCallback.ResultCode)) } },
  };
}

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
      payload: withoutProviderText(fields.payload),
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
// Subscription payments
// ============================================================================

export type CallbackOutcome =
  | "credited"
  | "duplicate"
  | "failed_recorded"
  | "amount_mismatch"
  | "unmatched"
  | "rejected";

const PAYMENT_COLUMNS =
  "id, status, subscription_id, expected_amount, phone, checkout_request_id, provider_reference, confirmed_via, review_reason, created_at, prompt_requested_at, query_attempts, last_queried_at";

interface PaymentRow {
  id: string;
  status: TransactionStatus;
  subscription_id: string;
  expected_amount: number;
  phone: string | null;
  checkout_request_id: string | null;
  provider_reference: string | null;
  confirmed_via: ConfirmedVia | null;
  review_reason: PaymentReviewReason | null;
  created_at: string;
  prompt_requested_at: string | null;
  query_attempts: number;
  last_queried_at: string | null;
}
type PaymentChange = Database["public"]["Tables"]["payment_transactions"]["Update"];

/** In review only because M-Pesa never answered, so its own late answer may still settle it (0032). */
const isUnanswered = (p: Pick<PaymentRow, "status" | "review_reason">) =>
  p.status === "review" && (p.review_reason === "no_result" || p.review_reason === "prompt_unconfirmed");
const isOpen = (p: Pick<PaymentRow, "status" | "review_reason">) =>
  p.status === "pending" || p.status === "expired" || isUnanswered(p);

/**
 * Changes a payment only if it is still as we read it. "moved" means something else (a callback, a status check,
 * an administrator) changed it in between, so the caller must look again rather than assume.
 */
async function changeIfStill(admin: AdminClient, row: PaymentRow, change: PaymentChange): Promise<"done" | "moved" | { error: string }> {
  const { data, error } = await admin
    .from("payment_transactions")
    .update({ ...change, reconciliation_claimed_at: null, reconciliation_claim_token: null })
    .eq("id", row.id)
    .eq("status", row.status)
    .select("id");
  if (error) return { error: error.message };
  return data && data.length > 0 ? "done" : "moved";
}

/** The student is already enrolled through another completed payment, so this money would be a second charge. */
async function alreadyCovered(admin: AdminClient, row: PaymentRow): Promise<boolean> {
  const { data, error } = await admin.rpc("payment_already_covered", { p_payment_id: row.id });
  if (error) throw new Error(`Could not check for another payment: ${error.message}`);
  return data === true;
}

const isUuid = (s: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);

/**
 * The payment a callback is about: by M-Pesa's request id or, if we never got to store that (its reply to our
 * request was lost), by the payment's own callback address.
 */
async function findPayment(admin: AdminClient, checkoutRequestId: string, paymentRef?: string) {
  const byRequest = await admin
    .from("payment_transactions")
    .select(PAYMENT_COLUMNS)
    .eq("checkout_request_id", checkoutRequestId)
    .maybeSingle();
  if (byRequest.error || byRequest.data || !paymentRef || !isUuid(paymentRef)) return byRequest;

  const byAddress = await admin.from("payment_transactions").select(PAYMENT_COLUMNS).eq("id", paymentRef).maybeSingle();
  // A payment that is known to belong to a different request is not this one.
  if (byAddress.data?.checkout_request_id) return { data: null, error: null };
  return byAddress;
}

/**
 * Applies one Daraja STK callback, end to end: logs it, finds its payment, verifies the amount and phone, and only
 * then completes the payment, which credits both wallets and enrols the student in one step in the database.
 * Anything that says money moved but can't be completed safely goes to an administrator instead of being dropped.
 * Never throws for an ordinary "nothing to do" case; Daraja gets a 200 either way so it stops retrying.
 *
 * `paymentRef` is the payment id from the callback address, when it has one.
 */
export async function applyStkCallback(
  admin: AdminClient,
  parsed: ParsedStkCallback,
  rawPayload: unknown,
  paymentRef?: string,
): Promise<CallbackOutcome> {
  const parentId = await logCallback(admin, {
    outcome: "received",
    checkoutRequestId: parsed.checkoutRequestId,
    merchantRequestId: parsed.merchantRequestId,
    resultCode: parsed.resultCode,
    payload: rawPayload as Json,
  });

  const finish = async (outcome: CallbackOutcome, detail?: string, paymentTransactionId?: string) => {
    await logCallback(admin, {
      outcome,
      outcomeDetail: detail,
      parentId,
      checkoutRequestId: parsed.checkoutRequestId,
      merchantRequestId: parsed.merchantRequestId,
      resultCode: parsed.resultCode,
      payload: rawPayload as Json,
      paymentTransactionId,
    });
    return outcome;
  };

  // Looks again if the payment changed while we were deciding (for example a status check finished first).
  let paymentId = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await findPayment(admin, parsed.checkoutRequestId, paymentRef);
    if (error) {
      console.error("[mpesa callback] payment lookup failed:", error.message);
      return finish("rejected", "database lookup failed");
    }
    if (!data) return finish("unmatched", "no matching payment_transactions row");

    const row = data as PaymentRow;
    paymentId = row.id;
    const decision = await decide(admin, row, parsed);
    if (!decision.change) return finish(decision.outcome, decision.detail, row.id);

    const result = await changeIfStill(admin, row, decision.change);
    if (result === "moved") continue;
    if (result === "done") return finish(decision.outcome, decision.detail, row.id);

    const paid = parsed.resultCode === 0 ? "PAID but " : "";
    console.error(`[mpesa callback] ${paid}could not update payment ${row.id}:`, result.error);
    return finish("rejected", "payment update failed — needs manual review", row.id);
  }
  console.error(`[mpesa callback] payment ${paymentId} kept changing; nothing was applied.`);
  return finish("rejected", "payment kept changing");
}

async function decide(
  admin: AdminClient,
  row: PaymentRow,
  parsed: ParsedStkCallback,
): Promise<{ outcome: CallbackOutcome; detail?: string; change?: PaymentChange }> {
  const received = {
    callback_amount: parsed.amount,
    callback_phone: parsed.phone,
    callback_received_at: new Date().toISOString(),
  };
  const ids = {
    checkout_request_id: parsed.checkoutRequestId,
    merchant_request_id: parsed.merchantRequestId ?? null,
  };
  const amountOk = amountMatches(row.expected_amount, parsed.amount);

  if (parsed.resultCode !== 0) {
    // A late failure never undoes an `expired` payment (it can only still be paid) or a decided one.
    if (!isOpen(row) || row.status === "expired") return { outcome: "duplicate", detail: `payment already ${row.status}` };
    return {
      outcome: "failed_recorded",
      detail: describeResult(parsed.resultCode),
      change: {
        ...ids,
        status: "failed",
        result_code: parsed.resultCode,
        result_desc: describeResult(parsed.resultCode),
        callback_received_at: received.callback_received_at,
      },
    };
  }

  // From here on M-Pesa says money was taken. Verify BEFORE crediting: a claim of success is not proof of it.
  if (row.status === "completed") {
    if (!amountOk) return { outcome: "amount_mismatch", detail: "payment was already completed by a status check" };
    if (row.confirmed_via === "query" && !row.provider_reference && parsed.receipt) {
      return {
        outcome: "duplicate",
        detail: "already completed by a status check; receipt added",
        change: { provider_reference: parsed.receipt, ...received },
      };
    }
    return { outcome: "duplicate", detail: "payment already completed" };
  }

  const review = (reason: PaymentReviewReason, desc: string): PaymentChange => ({
    ...ids,
    ...received,
    status: "review",
    review_reason: reason,
    phone_mismatch: reason === "phone_mismatch",
    result_code: 0,
    result_desc: desc,
    // The receipt is what the administrator looks up on the M-Pesa statement.
    ...(parsed.receipt && { provider_reference: parsed.receipt }),
  });

  if (row.status === "failed") {
    // An administrator already dealt with this very receipt.
    if (parsed.receipt && row.provider_reference === parsed.receipt) {
      return { outcome: "duplicate", detail: "payment already reviewed" };
    }
    return {
      outcome: "rejected",
      detail: "M-Pesa reported success after a failure; sent to review",
      change: review("paid_after_failure", "M-Pesa first reported that this payment failed, then that it was paid."),
    };
  }
  if (row.status === "cancelled") return { outcome: "rejected", detail: "payment was cancelled" };
  if (!isOpen(row)) return { outcome: "duplicate", detail: `payment already ${row.status}` };

  if (!amountOk) {
    return {
      outcome: "amount_mismatch",
      change: review("amount_mismatch", `Callback amount ${parsed.amount ?? "missing"} did not match expected ${row.expected_amount}.`),
    };
  }
  if (!phoneMatches(row.phone, parsed.phone)) {
    return {
      outcome: "rejected",
      detail: "callback phone did not match",
      change: review("phone_mismatch", "Callback phone did not match the number the STK prompt was sent to."),
    };
  }
  if (await alreadyCovered(admin, row)) {
    return {
      outcome: "rejected",
      detail: "student already enrolled by another payment; sent to review",
      change: review("double_payment", "The student was already enrolled through another payment."),
    };
  }

  return {
    outcome: "credited",
    change: {
      ...ids,
      ...received,
      status: "completed",
      result_code: 0,
      result_desc: describeResult(0),
      confirmed_via: "callback",
      provider_reference: parsed.receipt ?? "",
      paid_at: (parseDarajaTimestamp(parsed.transactionDate) ?? new Date()).toISOString(),
    },
  };
}

// ============================================================================
// STK Query — asking Safaricom for a payment's outcome when the callback hasn't
// (yet) arrived.
// ============================================================================

export type ReconcileOutcome =
  | "already_final"
  | "completed"
  | "failed"
  | "expired"
  | "sent_to_review"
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
/** An M-Pesa prompt is long dead by now, so an attempt with no recorded prompt can't still be in progress. */
const UNSENT_PAYMENT_MINUTES = 10;
/** Safaricom has had every chance to answer by now; a person has to look. */
const NO_RESULT_MINUTES = 120;
/** A student's own page asks repeatedly; Safaricom is asked at most this often about one payment. */
const MIN_SECONDS_BETWEEN_QUERIES = 10;

const minutesSince = (iso: string) => (Date.now() - new Date(iso).getTime()) / 60_000;

/**
 * Asks Daraja about a payment that has no final answer yet and applies a DEFINITE result only: ResultCode 0
 * completes it, any other code fails it, and "still processing" or no answer changes nothing — until
 * NO_RESULT_MINUTES, when it is handed to an administrator instead of blocking the student for ever.
 *
 * Before calling Daraja it takes an atomic, lease-based claim (claim_payment_for_reconciliation, 0027), so the
 * scheduled sweep, a student's own check and a new payment attempt never act on one payment at once. The claim is
 * cleared together with the final change, or released in `finally`. If the claim fails for any reason, Daraja is
 * not called. `queryFn` exists so tests can stand in for Safaricom.
 */
export async function reconcilePendingPayment(
  admin: AdminClient,
  transactionId: string,
  queryFn: (checkoutRequestId: string) => ReturnType<typeof queryStkPushStatus> = queryStkPushStatus,
  leaseMinutes: number = DEFAULT_RECONCILE_LEASE_MINUTES,
): Promise<ReconcileResult> {
  const { data, error } = await admin.from("payment_transactions").select(PAYMENT_COLUMNS).eq("id", transactionId).maybeSingle();
  if (error) console.error(`[mpesa query] lookup failed for payment ${transactionId}:`, error.message);
  if (error || !data) return { outcome: "rejected", status: "unknown" };

  const row = data as PaymentRow;
  if (!isOpen(row)) return { outcome: "already_final", status: row.status };

  const apply = async (outcome: ReconcileOutcome, change: PaymentChange): Promise<ReconcileResult> => {
    const result = await changeIfStill(admin, row, change);
    if (result === "done") return { outcome, status: change.status! };
    if (result === "moved") {
      const { data: now } = await admin.from("payment_transactions").select("status").eq("id", row.id).maybeSingle();
      return { outcome: "already_final", status: now?.status ?? row.status };
    }
    const paid = change.status === "completed" ? "PAID (per query) but " : "";
    console.error(`[mpesa query] ${paid}could not update payment ${row.id}:`, result.error);
    return { outcome: "rejected", status: row.status };
  };

  if (!row.checkout_request_id) {
    // Nothing to ask Daraja about. If we never asked for a prompt, nobody can have paid; if we did and the reply
    // was lost, somebody might have, and their callback (which names this payment) settles it if it comes.
    if (row.status === "pending" && minutesSince(row.created_at) >= UNSENT_PAYMENT_MINUTES) {
      return row.prompt_requested_at
        ? apply("sent_to_review", {
            status: "review",
            review_reason: "prompt_unconfirmed",
            result_desc: "Safaricom's reply to the payment request was lost, so it isn't known whether the student paid.",
          })
        : apply("expired", { status: "expired", result_desc: "No M-Pesa prompt was recorded for this attempt." });
    }
    return { outcome: "query_unavailable", status: row.status };
  }

  if (row.last_queried_at && minutesSince(row.last_queried_at) * 60 < MIN_SECONDS_BETWEEN_QUERIES) {
    return { outcome: "still_pending", status: row.status };
  }

  const { data: claimToken, error: claimError } = await admin.rpc("claim_payment_for_reconciliation", {
    p_payment_id: row.id,
    p_lease_minutes: leaseMinutes,
  });
  if (claimError) {
    console.error(`[mpesa query] claim RPC failed for payment ${transactionId}:`, claimError.message);
    return { outcome: "claim_failed", status: row.status };
  }
  // Someone else is already checking this payment. Not an error.
  if (!claimToken) return { outcome: "already_claimed", status: row.status };

  try {
    let result: Awaited<ReturnType<typeof queryStkPushStatus>> | null = null;
    try {
      result = await queryFn(row.checkout_request_id);
    } catch (err) {
      console.error(`[mpesa query] STK query failed for payment ${transactionId}:`, err instanceof Error ? err.message : err);
    }
    await bumpQueryAttempt(admin, row.id, row.query_attempts);

    if (!result || result.resultCode === null) {
      if (row.status === "pending" && minutesSince(row.created_at) >= NO_RESULT_MINUTES) {
        return await apply("sent_to_review", {
          status: "review",
          review_reason: "no_result",
          result_desc: "M-Pesa never gave a final answer for this payment.",
        });
      }
      return { outcome: result ? "still_pending" : "query_unavailable", status: row.status };
    }

    if (result.resultCode !== 0) {
      // An `expired` payment can only still be paid; M-Pesa saying it wasn't changes nothing.
      if (row.status === "expired") return { outcome: "already_final", status: row.status };
      return await apply("failed", { status: "failed", result_code: result.resultCode, result_desc: describeResult(result.resultCode) });
    }

    if (await alreadyCovered(admin, row)) {
      return await apply("sent_to_review", {
        status: "review",
        review_reason: "double_payment",
        result_code: 0,
        result_desc: "The student was already enrolled through another payment.",
      });
    }
    // Daraja itself confirms success, but its answer carries no amount, phone or receipt, so this is recorded as
    // confirmed_via = 'query'. If the callback arrives later, it adds the receipt.
    return await apply("completed", {
      status: "completed",
      result_code: 0,
      result_desc: describeResult(0),
      confirmed_via: "query",
      ...(result.merchantRequestId && { merchant_request_id: result.merchantRequestId }),
      paid_at: new Date().toISOString(),
    });
  } catch (err) {
    console.error(`[mpesa query] check failed for payment ${transactionId}:`, err instanceof Error ? err.message : err);
    return { outcome: "rejected", status: row.status };
  } finally {
    // Best effort: if this never runs (a crash), the lease simply expires. Never changes what is returned.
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

export type EarlierPayment = { state: "clear" } | { state: "paid"; paymentId: string } | { state: "waiting"; paymentId: string } | { state: "review" };

/**
 * Called before a new payment is started. A failed or cancelled payment is final and never in the way. One that
 * has no final answer is settled with Daraja first, because the student may have paid without us hearing about it;
 * until the answer is known a second prompt could charge them twice.
 */
export async function settleEarlierPayment(
  admin: AdminClient,
  subscriptionId: string,
  queryFn: (checkoutRequestId: string) => ReturnType<typeof queryStkPushStatus> = queryStkPushStatus,
): Promise<EarlierPayment> {
  const { data, error } = await admin
    .from("payment_transactions")
    .select("id, status, review_reason")
    .eq("subscription_id", subscriptionId)
    .in("status", ["pending", "review"]);
  if (error || !data) throw new Error(`Could not check earlier payments: ${error?.message ?? "no data"}`);

  const rows = data as Pick<PaymentRow, "id" | "status" | "review_reason">[];
  // Under review means money may have been taken, and a person has to decide.
  if (rows.some((p) => !isOpen(p))) return { state: "review" };

  for (const open of rows) {
    const { status } = await reconcilePendingPayment(admin, open.id, queryFn);
    if (status === "completed") return { state: "paid", paymentId: open.id };
    if (status === "review") return { state: "review" };
    if (status !== "failed" && status !== "cancelled" && status !== "expired") return { state: "waiting", paymentId: open.id };
  }
  return { state: "clear" };
}

async function bumpQueryAttempt(admin: AdminClient, id: string, currentAttempts: number): Promise<void> {
  const { error } = await admin
    .from("payment_transactions")
    .update({ last_queried_at: new Date().toISOString(), query_attempts: currentAttempts + 1 })
    .eq("id", id)
    .in("status", ["pending", "expired", "review"]); // a final payment can't change, and needs no bookkeeping
  if (error) {
    console.error(`[mpesa query] could not record query attempt for payment ${id}:`, error.message);
  }
}

// ============================================================================
// Scheduled sweep — checks every payment that still has no final answer, through
// the same reconcilePendingPayment() (and claim) as everything else.
// ============================================================================

export interface StkSweepResult {
  paymentId: string;
  outcome: ReconcileOutcome;
}

/** Already closed or with an administrator, so M-Pesa is only asked now and then, and not for ever. */
const RECHECK_MINUTES = 60;
const RECHECK_DAYS = 3;

export async function sweepStalePendingStkPayments(
  admin: AdminClient,
  options: { staleMinutes: number; leaseMinutes?: number },
): Promise<StkSweepResult[]> {
  const { data, error } = await admin
    .from("payment_transactions")
    .select("id, created_at, status, review_reason, checkout_request_id, last_queried_at")
    .in("status", ["pending", "expired", "review"]);
  if (error || !data) {
    if (error) console.error("[mpesa sweep] could not list open payments:", error.message);
    return [];
  }

  const results: StkSweepResult[] = [];
  for (const p of data as PaymentRow[]) {
    if (!isOpen(p) || minutesSince(p.created_at) < options.staleMinutes) continue;
    if (p.status !== "pending") {
      if (!p.checkout_request_id || minutesSince(p.created_at) > RECHECK_DAYS * 24 * 60) continue;
      if (p.last_queried_at && minutesSince(p.last_queried_at) < RECHECK_MINUTES) continue;
    }
    const { outcome } = await reconcilePendingPayment(admin, p.id, undefined, options.leaseMinutes);
    results.push({ paymentId: p.id, outcome });
  }
  return results;
}
