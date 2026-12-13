import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionProfile, requireRole } from "@/lib/auth";

// The only two places a profile phone number is shown: to its owner, and to administrators. Browser
// sessions cannot read profiles.phone (migration 0028), so these use the server's key — and each works out
// who is asking from their login first, never from anything the caller passes in.

/**
 * The signed-in person's own phone number. Throws if it can't be read, so that Settings never shows an
 * empty box whose next save would erase the stored number.
 */
export async function getOwnPhone(): Promise<string | null> {
  const session = await getSessionProfile();
  if (!session) return null;
  const { data, error } = await createAdminClient().from("profiles").select("phone").eq("id", session.user.id).single();
  if (error) throw new Error(`Could not read the profile phone number: ${error.message}`);
  return data.phone;
}

/** Coaches' phone numbers by profile id, for Admin → Teachers. Redirects anyone who isn't an administrator. */
export async function getTeacherPhonesForAdmin(): Promise<Map<string, string | null>> {
  await requireRole("admin");
  const { data, error } = await createAdminClient().from("profiles").select("id, phone").eq("role", "teacher");
  if (error) console.error("[admin] could not read coach phone numbers:", error.message);
  return new Map((data ?? []).map((p) => [p.id, p.phone]));
}
