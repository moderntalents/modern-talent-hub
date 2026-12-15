"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AGE_GATE_MESSAGE, isAgeCleared } from "@/lib/age-gate";
import * as service from "@/lib/progress/service";

// What a coach's browser can call. Each action works out WHO is asking from their login, checks the role and
// the age gate, and only then uses the server's key. Whether this coach may write about this student is
// decided in the database. Failures come back as { ok: false, message } rather than thrown errors, because
// production hides thrown server-action errors behind a generic screen.

const fail = (message: string) => ({ ok: false, message }) as const;

async function asCoach<T extends object>(
  step: string,
  run: (admin: service.Admin, teacherId: string) => Promise<service.Result<T>>,
): Promise<service.Result<T>> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return fail("Please sign in again.");
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    if (profile?.role !== "teacher") return fail("Only a teacher or coach can do that.");
    if (!(await isAgeCleared(user.id, profile.role))) return fail(AGE_GATE_MESSAGE);

    const result = await run(createAdminClient(), user.id);
    if (result.ok) {
      revalidatePath("/teacher/progress", "layout");
      revalidatePath("/student/progress", "layout");
      revalidatePath("/admin/progress", "layout");
    }
    return result;
  } catch (err) {
    console.error(`[progress] ${step} failed:`, err);
    return fail("Something went wrong. Please try again.");
  }
}

export async function saveProgressEntry(input: service.EntryInput) {
  return asCoach("save note", (admin, teacherId) => service.saveEntry(admin, teacherId, input));
}

export async function deleteProgressEntry(entryId: string) {
  return asCoach("delete note", (admin, teacherId) => service.deleteEntry(admin, teacherId, entryId));
}

export async function saveTermReport(input: service.ReportInput, publish: boolean) {
  return asCoach("save report", (admin, teacherId) => service.saveReport(admin, teacherId, input, publish === true));
}

export async function reopenTermReport(reportId: string) {
  return asCoach("reopen report", (admin, teacherId) => service.setReportPublished(admin, teacherId, reportId, false));
}

export async function deleteTermReportDraft(reportId: string) {
  return asCoach("delete draft", (admin, teacherId) => service.deleteReportDraft(admin, teacherId, reportId));
}
