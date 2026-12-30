"use server";

import { redirect } from "next/navigation";
import { hashToken } from "@/lib/consent";
import { call } from "@/lib/hubs/service";
import { createAdminClient } from "@/lib/supabase/admin";

// The guardian's answer about one hub. Public, as in ../consent/actions.ts: the secret in the email link proves who it
// is, and only pressing a button (never just opening the link) decides anything.
export async function decideHubConsent(form: FormData): Promise<void> {
  const token = String(form.get("token") ?? "");
  const decision = String(form.get("decision") ?? "");
  let result = "invalid";
  try {
    if (token && token.length <= 200) result = await call<string>(createAdminClient(), "hub_consent_decide", { p_token_hash: hashToken(token), p_decision: decision });
  } catch (err) {
    console.error("[hubs] guardian decision failed:", err instanceof Error ? err.message : err);
    result = "error";
  }
  redirect(`/guardian/done?r=${encodeURIComponent(["approved", "declined"].includes(result) ? `hub-${result}` : result)}`);
}
