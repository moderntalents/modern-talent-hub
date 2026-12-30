import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { isCurrent } from "@/lib/enrolment";
import { hubTitles } from "@/lib/hubs/service";

export interface ActiveEnrolment {
  id: string;
  title: string;
  /** The lesson's or activity's page, or null when its coach has taken it down, so there is no page to open. */
  href: string | null;
  note: string | null;
}

type Subscription = {
  id: string;
  lesson_id: string | null;
  activity_id: string | null;
  hub_id: string | null;
  status: string;
  current_period_end: string | null;
};

/**
 * A student's enrolments, for the list on their dashboard. The enrolments are read with the student's own login;
 * the titles come from the server, because the database hides a lesson whose paid time has ended and anything no
 * longer published. Only the title and whether it is published are read: opening the page still checks access.
 */
export async function getActiveEnrolments(supabase: SupabaseClient, studentId: string): Promise<ActiveEnrolment[]> {
  const { data } = await supabase
    .from("subscriptions")
    .select("id, lesson_id, activity_id, hub_id, status, current_period_end")
    .eq("student_id", studentId)
    .eq("status", "active")
    .returns<Subscription[]>();
  const enrolments = data ?? [];

  const [lessons, activities, hubs] = await Promise.all([
    titles("lessons", enrolments.flatMap((e) => (e.lesson_id ? [e.lesson_id] : []))),
    titles("activities", enrolments.flatMap((e) => (e.activity_id ? [e.activity_id] : []))),
    hubTitles(createAdminClient(), enrolments.flatMap((e) => (e.hub_id ? [e.hub_id] : []))),
  ]);

  return enrolments.map((e) => {
    if (e.hub_id) {
      const note = isCurrent(e) ? null : "The time you paid for has ended. Tap to see it.";
      return { id: e.id, title: hubs.get(e.hub_id)?.title ?? "Hub", href: `/student/hubs/${e.hub_id}`, note };
    }
    const item = e.lesson_id ? lessons.get(e.lesson_id) : activities.get(e.activity_id!);
    const title = item?.title ?? (e.lesson_id ? "Lesson" : "Activity");
    if (item && item.status !== "published") {
      return { id: e.id, title, href: null, note: "Not available right now. Please ask your coach." };
    }
    if (!e.lesson_id) return { id: e.id, title, href: `/student/marketplace/${e.activity_id}`, note: null };
    return {
      id: e.id,
      title,
      href: `/student/lessons/${e.lesson_id}`,
      note: isCurrent(e) ? null : "The time you paid for has ended. Tap to see it.",
    };
  });
}

async function titles(table: "lessons" | "activities", ids: string[]): Promise<Map<string, { title: string; status: string }>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await createAdminClient().from(table).select("id, title, status").in("id", ids);
  if (error) console.error(`[enrolments] could not read ${table}:`, error.message);
  return new Map((data ?? []).map((row) => [row.id, { title: row.title, status: row.status }]));
}
