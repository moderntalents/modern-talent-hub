"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AGE_GATE_MESSAGE, isAgeCleared } from "@/lib/age-gate";

/**
 * Activities priced at 0 skip payment entirely and are activated immediately. A priced activity is always
 * refused here, whether payments are on or off. Problems are returned, not thrown, because production hides
 * thrown server-action errors.
 * Runs the actual insert with the service role because RLS only allows a
 * client-authored subscription row in "pending_payment" state (see
 * subscriptions_student_insert in 0001_init.sql) — every price/status check
 * that would normally live in that policy is done here instead, server-side.
 */
export async function enrolFree(activityId: string): Promise<{ error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Sign in required." };
  if (!(await isAgeCleared(user.id))) return { error: AGE_GATE_MESSAGE };

  const { data: activity, error: activityError } = await supabase
    .from("activities")
    .select("id, teacher_id, price, status")
    .eq("id", activityId)
    .single();
  if (activityError || !activity) return { error: "Activity not found." };
  if (activity.status !== "published") return { error: "This activity is not available." };

  if (activity.price > 0) return { error: "This activity has a price, so it can't be joined for free." };

  const { error } = await createAdminClient().from("subscriptions").upsert(
    {
      student_id: user.id,
      activity_id: activity.id,
      teacher_id: activity.teacher_id,
      status: "active",
      // A free activity has no end, also for someone whose paid time ended before it became free.
      current_period_end: null,
    },
    { onConflict: "student_id,activity_id" },
  );
  if (error) {
    console.error("[enrolFree] failed:", error.message);
    return { error: "Could not enrol. Please try again." };
  }

  revalidatePath(`/student/marketplace/${activityId}`);
  revalidatePath("/student/subscriptions");
  return {};
}
