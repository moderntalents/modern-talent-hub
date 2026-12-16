"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { PAYMENTS_ENABLED_KEY } from "@/lib/constants";
import { testMpesaSignIn } from "@/lib/mpesa";

export type SettingsActionState = { ok: boolean; message: string } | null;

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Why the caller may not do this, or null for an administrator. */
async function refuseNonAdmin(supabase: Supabase): Promise<SettingsActionState> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in required." };

  const { data: caller } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  return caller?.role === "admin" ? null : { ok: false, message: "Admin access required." };
}

/** Signs in to Safaricom with the stored key and secret. Its messages never contain either. */
export async function checkMpesaSignIn(): Promise<SettingsActionState> {
  const refused = await refuseNonAdmin(await createClient());
  if (refused) return refused;
  try {
    await testMpesaSignIn();
    return { ok: true, message: "Safaricom accepted the consumer key and secret." };
  } catch (err) {
    console.error("[admin/settings] M-Pesa sign-in test failed:", err instanceof Error ? err.message : err);
    return { ok: false, message: "Safaricom didn't accept the sign-in, or couldn't be reached. Check MPESA_ENV, MPESA_CONSUMER_KEY and MPESA_CONSUMER_SECRET." };
  }
}

export async function setPaymentsEnabled(enabled: boolean): Promise<SettingsActionState> {
  const supabase = await createClient();
  const refused = await refuseNonAdmin(supabase);
  if (refused) return refused;

  const { error } = await supabase
    .from("platform_settings")
    .upsert({ key: PAYMENTS_ENABLED_KEY, value: enabled }, { onConflict: "key" });
  if (error) return { ok: false, message: error.message };

  // Student marketplace/subscription pages and the coach dashboard all branch on this.
  revalidatePath("/admin/settings");
  revalidatePath("/student", "layout");
  revalidatePath("/teacher", "layout");
  return {
    ok: true,
    message: enabled ? "Payments are ON." : "Payments are OFF. Priced activities can't be joined until payments are on.",
  };
}
