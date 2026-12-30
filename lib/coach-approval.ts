import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** platform_settings key: true while new coaches are approved by the app (migration 0041). Off or missing: by a person. */
export const COACH_APPROVAL_KEY = "coach_approval_automatic";

/**
 * May this coach use the teacher area? In automatic mode a new coach who passes the checks is approved here.
 * The caller must have worked out who the coach is from their login. If anything goes wrong they keep waiting.
 */
export async function isCoachApproved(teacherId: string): Promise<boolean> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("check_coach_approval", { p_teacher: teacherId });
  if (!error) return data === true;
  if (error.code !== "PGRST202") console.error("[coach approval] check failed:", error.message); // PGRST202: before migration 0041
  const { data: row } = await admin.from("teacher_profiles").select("approved").eq("profile_id", teacherId).maybeSingle();
  return row?.approved === true;
}
