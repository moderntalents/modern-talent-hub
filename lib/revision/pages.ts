import "server-only";
import { getSessionProfile } from "@/lib/auth";
import { cookies } from "next/headers";
import { FAITH_COOKIE, isFaith, type Faith } from "@/lib/revision/faith";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isGradeCode, type GradeCode } from "@/lib/education";
import { RevisionNotSetUp, type Admin } from "@/lib/revision/service";

// Helpers for the Revision Centre's pages. Who is asking always comes from the login.

export type Search = Promise<Record<string, string | string[] | undefined>>;
export const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/** The signed-in person, and the server's own database access. The layouts have already checked the role and the age gate. */
export async function revisionContext(): Promise<{ userId: string; role: string; admin: Admin }> {
  const session = await getSessionProfile();
  return { userId: session!.user.id, role: session!.profile.role, admin: createAdminClient() };
}

/** Which grade a student is looking at: the one picked, else their own. */
export async function studentGrade(userId: string, picked: string | undefined): Promise<{ grade: GradeCode | null; mine: GradeCode | null }> {
  const supabase = await createClient();
  const { data } = await supabase.from("student_profiles").select("grade_code").eq("profile_id", userId).maybeSingle();
  const mine = isGradeCode(data?.grade_code) ? data.grade_code : null;
  return { grade: isGradeCode(picked) ? picked : mine, mine };
}

/** CRE or IRE for PP1 and PP2, as a grown-up chose it on this phone. */
export async function chosenFaith(): Promise<Faith | null> {
  const v = (await cookies()).get(FAITH_COOKIE)?.value;
  return isFaith(v) ? v : null;
}

/** Null when the database doesn't have the Revision Centre yet, so the page can say so instead of failing. */
export async function whenReady<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (err) {
    if (err instanceof RevisionNotSetUp) return null;
    throw err;
  }
}
