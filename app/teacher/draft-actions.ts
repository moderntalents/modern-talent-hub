"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { removeVideoStreams } from "@/lib/video-streams";

const FAILED = "This draft couldn't be deleted. Please try again.";

/**
 * Deletes a coach's own draft with its files, then opens their list. An unpublished lesson or activity is a
 * draft too, and deleting it would take its enrolments and homework with it. So a lesson that students have used stays,
 * and an activity they have used is gone for the coach while the students' own records (enrolments, payments, progress)
 * are kept: it is marked with archived_at, which the database allows only for a draft (0043_archive_activities.sql).
 */
export async function deleteDraft(kind: "lesson" | "activity", id: string): Promise<{ error: string }> {
  const lesson = kind === "lesson";
  const table = lesson ? "lessons" : "activities";
  const bucket = lesson ? "lesson-materials" : "activity-materials";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Please log in again." };

  const { data: item } = await supabase.from(table).select("teacher_id, status").eq("id", id).maybeSingle();
  if (!item || item.teacher_id !== user.id) return { error: `This ${kind} wasn't found.` };
  if (item.status !== "draft") return { error: `Only drafts can be deleted. Unpublish this ${kind} first.` };

  // Read with the service role, so that no record can be missed because the coach isn't allowed to see it.
  const admin = createAdminClient();
  const [enrolments, live, homework, notes, reports, files] = await Promise.all([
    lesson
      ? admin.from("subscriptions").select("id").eq("lesson_id", id).limit(1)
      : admin.from("subscriptions").select("id").eq("activity_id", id).limit(1),
    lesson
      ? admin.from("live_sessions").select("id").eq("lesson_id", id)
      : admin.from("live_sessions").select("id").eq("activity_id", id),
    lesson ? admin.from("assignments").select("id").eq("lesson_id", id) : { data: [], error: null },
    lesson ? { data: [], error: null } : admin.from("progress_entries").select("id").eq("activity_id", id).limit(1),
    lesson ? { data: [], error: null } : admin.from("term_reports").select("id").eq("activity_id", id).limit(1),
    lesson
      ? admin.from("lesson_materials").select("storage_path").eq("lesson_id", id)
      : admin.from("activity_materials").select("storage_path").eq("activity_id", id),
  ]);
  const ids = (rows: { id: string }[] | null) => (rows ?? []).map((r) => r.id);
  const none = { data: [], error: null };
  const [joined, handedIn] = await Promise.all([
    live.data?.length
      ? admin.from("live_session_participants").select("id").in("session_id", ids(live.data)).limit(1)
      : none,
    homework.data?.length
      ? admin.from("assignment_submissions").select("id").in("assignment_id", ids(homework.data)).limit(1)
      : none,
  ]);

  const failed = [enrolments, live, homework, notes, reports, files, joined, handedIn].find((r) => r.error);
  if (failed) {
    console.error("[drafts] check before deleting failed:", failed.error?.message);
    return { error: FAILED };
  }
  if ([enrolments, joined, handedIn, notes, reports].some((r) => r.data?.length)) {
    if (lesson) return { error: "Students have used this lesson, so it can't be deleted. It stays hidden while it's a draft." };
    const { data: gone, error: keepError } = await supabase
      .from("activities")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", id)
      .eq("teacher_id", user.id)
      .eq("status", "draft")
      .select("id");
    if (keepError || !gone?.length) {
      if (keepError) console.error("[drafts] removing a used draft failed:", keepError.message);
      return { error: FAILED };
    }
    revalidatePath("/teacher");
    revalidatePath("/teacher/activities");
    redirect("/teacher/activities", RedirectType.replace);
  }

  // The status is checked again here, in case it was published a moment ago.
  const { data: deleted, error } = await supabase
    .from(table)
    .delete()
    .eq("id", id)
    .eq("teacher_id", user.id)
    .eq("status", "draft")
    .select("id");
  if (error || !deleted?.length) {
    if (error) console.error("[drafts] delete failed:", error.message);
    return { error: FAILED };
  }

  // The coach's own access to the files ended with the draft, so the service role removes them.
  const paths = (files.data ?? []).map((f) => f.storage_path);
  if (paths.length) {
    const { error: filesError } = await admin.storage.from(bucket).remove(paths);
    if (filesError) console.error("[drafts] files left behind:", filesError.message);
    await removeVideoStreams(bucket, paths);
  }

  revalidatePath("/teacher");
  revalidatePath(`/teacher/${table}`);
  redirect(`/teacher/${table}`, RedirectType.replace);
}
