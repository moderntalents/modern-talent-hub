"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { PaymentDecision } from "@/lib/supabase/types";

export type ReviewResult = { ok: boolean; message: string };

/**
 * Records an administrator's decision. Every rule (who may decide, the reason, the receipt, the amount, one credit
 * only) is enforced by the database functions in 0032; this only passes the decision on and reports back.
 */
export async function resolveReview(input: {
  kind: "payment" | "callback";
  id: string;
  decision: PaymentDecision;
  reason: string;
  receipt: string;
  paymentId: string;
}): Promise<ReviewResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in required." };
  const { data: caller } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (caller?.role !== "admin") return { ok: false, message: "Admin access required." };

  const admin = createAdminClient();
  const { error } =
    input.kind === "payment"
      ? await admin.rpc("admin_resolve_payment", {
          p_payment_id: input.id,
          p_admin_id: user.id,
          p_decision: input.decision,
          p_reason: input.reason,
          p_receipt: input.receipt || null,
        })
      : await admin.rpc("admin_resolve_callback", {
          p_callback_id: Number(input.id),
          p_admin_id: user.id,
          p_decision: input.decision,
          p_reason: input.reason,
          p_payment_id: input.paymentId || null,
        });

  if (error) {
    const [, message] = error.message.split("payment-review: ");
    if (!message) console.error(`[admin/payments] could not resolve ${input.kind} ${input.id}:`, error.message);
    return { ok: false, message: message ?? "Could not save the decision. Nothing was changed." };
  }

  revalidatePath("/admin", "layout");
  revalidatePath("/student", "layout");
  revalidatePath("/teacher", "layout");
  return { ok: true, message: "Decision saved." };
}
