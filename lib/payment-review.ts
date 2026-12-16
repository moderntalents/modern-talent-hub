import "server-only";
import { CONTACT_EMAIL } from "@/lib/legal";
import { missingMailerConfig, sendMail } from "@/lib/mailer";
import { getSiteUrl } from "@/lib/site";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { Database, MpesaCallbackOutcome, PaymentReviewReason } from "@/lib/supabase/types";

// Payments that need a person: listing them, finding what an unmatched confirmation could belong to, and telling
// the administrators. The decisions themselves are made in the database (0032: admin_resolve_payment /
// admin_resolve_callback), so nothing here can complete or close a payment.

type AdminClient = ReturnType<typeof createAdminClient>;
export type AttentionItem = Database["public"]["Functions"]["payment_attention_items"]["Returns"][number];

const REASONS: Record<PaymentReviewReason, string> = {
  amount_mismatch: "The amount M-Pesa reported is different from the price.",
  phone_mismatch: "M-Pesa reported a different phone number from the one the request went to.",
  paid_after_failure: "M-Pesa first said this failed, then said it was paid.",
  double_payment: "The student paid again while already enrolled.",
  no_result: "M-Pesa never gave a final answer.",
  prompt_unconfirmed: "Safaricom's reply was lost, so we don't know whether the student paid.",
  unmatched_callback: "An administrator linked an M-Pesa confirmation to this payment.",
  other: "Needs checking.",
};

export function reasonText(reason: PaymentReviewReason | MpesaCallbackOutcome): string {
  return REASONS[reason as PaymentReviewReason] ?? "M-Pesa says money was received, but it isn't on any payment.";
}

export async function listAttentionItems(admin: AdminClient): Promise<AttentionItem[]> {
  const { data, error } = await admin.rpc("payment_attention_items", {});
  if (error) throw new Error(`Could not list payments to check: ${error.message}`);
  return data ?? [];
}

export interface LinkCandidate {
  id: string;
  label: string;
}

/** Unfinished payments for exactly the amount received: the only ones the database would let it be linked to. */
export async function linkCandidates(admin: AdminClient, amount: number): Promise<LinkCandidate[]> {
  const { data, error } = await admin
    .from("payment_transactions")
    .select("id, created_at, checkout_request_id, student:profiles!payment_transactions_student_id_fkey(full_name)")
    .eq("expected_amount", amount)
    .in("status", ["pending", "expired", "failed", "review"])
    .is("checkout_request_id", null)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(`Could not list payments to link: ${error.message}`);
  return (data ?? []).map((p) => {
    const student = (p as unknown as { student: { full_name: string } | null }).student;
    const when = new Date(p.created_at).toLocaleString("en-KE", { timeZone: "Africa/Nairobi" });
    return { id: p.id, label: `${student?.full_name ?? "Student"}, ${when}` };
  });
}

/**
 * Emails the administrators about payments waiting for a person: once when each appears, then once a day until it
 * is dealt with. The email holds no names, numbers or amounts, only what kind of problem it is and where to look.
 * Returns how many items it was about. Never throws: an alert problem must not stop payments being checked.
 */
export async function sendPaymentAlerts(admin: AdminClient): Promise<number> {
  try {
    const items = await listAttentionItems(admin);
    if (items.length === 0) return 0;
    const missing = missingMailerConfig();
    if (missing.length > 0) {
      console.error(`[payment alerts] ${items.length} payment(s) need checking, but email isn't set up: ${missing.join(", ")}`);
      return 0;
    }

    // Marked before sending, so two overlapping runs can't both send; unmarked again if sending fails.
    const due: { key: string; item: AttentionItem }[] = [];
    for (const item of items) {
      const day = Math.floor((Date.now() - new Date(item.opened_at).getTime()) / 86_400_000);
      const key = `${item.item_key}:day-${day}`;
      const { error } = await admin.from("payment_alerts_sent").insert({ item_key: key });
      if (!error) due.push({ key, item });
      else if (error.code !== "23505") throw new Error(error.message);
    }
    if (due.length === 0) return 0;

    try {
      await sendMail(alertEmail(due.map((d) => d.item)));
    } catch (err) {
      await admin.from("payment_alerts_sent").delete().in("item_key", due.map((d) => d.key));
      throw err;
    }
    return due.length;
  } catch (err) {
    console.error("[payment alerts] could not send:", err instanceof Error ? err.message : err);
    return 0;
  }
}

function alertEmail(items: AttentionItem[]) {
  const url = `${getSiteUrl()}/admin/payments`;
  const test = process.env.VERCEL_ENV === "production" ? "" : "[TEST] ";
  const counts = new Map<string, number>();
  for (const i of items) counts.set(reasonText(i.reason), (counts.get(reasonText(i.reason)) ?? 0) + 1);
  const lines = [...counts].map(([reason, n]) => `${n} × ${reason}`);
  const title = items.length === 1 ? "1 M-Pesa payment needs checking" : `${items.length} M-Pesa payments need checking`;
  return {
    to: CONTACT_EMAIL,
    subject: `${test}${title}`,
    text: `${title}:\n\n${lines.join("\n")}\n\nSign in as an administrator to deal with them: ${url}\n\nYou'll be reminded once a day until each one is dealt with.`,
    html: `<p><strong>${title}</strong></p><ul>${lines.map((l) => `<li>${l}</li>`).join("")}</ul><p>Sign in as an administrator to deal with them: <a href="${url}">${url}</a></p><p>You'll be reminded once a day until each one is dealt with.</p>`,
  };
}
