import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isCurrent } from "@/lib/enrolment";
import { getDisplayNames } from "@/lib/messages/queries";

export interface ActivityStudent {
  id: string;
  name: string;
  /** False once the time they paid for has ended. */
  current: boolean;
}

/**
 * The students enrolled in one of a coach's own activities. The enrolments are read with the coach's own login, so the
 * database decides which ones they may see; only those students' names then come from the server.
 */
export async function getActivityStudents(supabase: SupabaseClient, activityId: string, teacherId: string): Promise<ActivityStudent[]> {
  const { data, error } = await supabase
    .from("subscriptions")
    .select("student_id, status, current_period_end")
    .eq("activity_id", activityId)
    .eq("teacher_id", teacherId)
    .eq("status", "active")
    .returns<{ student_id: string; status: string; current_period_end: string | null }[]>();
  if (error) console.error("[activities] could not list the students:", error.message);
  const rows = data ?? [];
  const names = await getDisplayNames(rows.map((r) => r.student_id));
  return rows
    .map((r) => ({ id: r.student_id, name: names.get(r.student_id) ?? "Student", current: isCurrent(r) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
