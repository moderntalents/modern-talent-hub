// Writing progress notes and term reports.
//
// Every function assumes the CALLER has already been identified from their login (lib/progress/actions.ts):
// `teacherId` is never taken from the browser. Whether this coach may write about this student is decided
// inside the database, by the functions in supabase/migrations/0029_progress_and_term_reports.sql. It takes
// the service-role client as a parameter so the tests can run the same code against a real Postgres.

import type { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { isUuid } from "@/lib/messages/rules";
import { friendlyProgressError, isSetupMissing, type SkillRating } from "@/lib/progress/rules";

export type Admin = ReturnType<typeof createAdminClient>;
export type Result<T extends object = object> = ({ ok: true } & T) | { ok: false; message: string };

const fail = (message: string) => ({ ok: false, message }) as const;
const NOT_FOUND = friendlyProgressError({ message: "progress:not_found" });

/** How fast one coach may write. A fixed window, counted in the database (hit_rate_limit from 0005). */
export const PROGRESS_LIMIT = { max: 300, seconds: 3600 } as const;

async function limited(admin: Admin, teacherId: string): Promise<string | null> {
  const { data, error } = await admin.rpc("hit_rate_limit", {
    p_key: `progress:${teacherId}`,
    p_max: PROGRESS_LIMIT.max,
    p_window_seconds: PROGRESS_LIMIT.seconds,
  });
  if (error) console.error("[progress] rate limiter unavailable:", error.message);
  // Fails closed, like messaging and sign-up.
  return !error && data === true ? null : "You're going a bit fast. Please wait a few minutes and try again.";
}

function explain(step: string, error: { code?: string; message: string }) {
  if (!/progress:[a-z_]+/.test(error.message)) console.error(`[progress] ${step} failed:`, error.message);
  return fail(friendlyProgressError(error));
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const isDay = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

export interface EntryInput {
  studentId: string;
  activityId: string;
  entryId?: string | null;
  date: string;
  skill: string;
  level: string | null;
  note: string;
}

export async function saveEntry(admin: Admin, teacherId: string, input: EntryInput): Promise<Result<{ id: string }>> {
  if (!isUuid(input?.studentId) || !isUuid(input.activityId) || (input.entryId && !isUuid(input.entryId))) return fail(NOT_FOUND);
  if (!isDay(input.date)) return fail(friendlyProgressError({ message: "progress:bad_date" }));
  const slow = await limited(admin, teacherId);
  if (slow) return fail(slow);
  const { data, error } = await admin.rpc("save_progress_entry", {
    p_teacher: teacherId,
    p_student: input.studentId,
    p_activity: input.activityId,
    p_entry: input.entryId || null,
    p_date: input.date,
    p_skill: text(input.skill),
    p_level: text(input.level) || null,
    p_note: text(input.note),
  });
  if (error) return explain("save note", error);
  return { ok: true, id: data };
}

export async function deleteEntry(admin: Admin, teacherId: string, entryId: string): Promise<Result> {
  if (!isUuid(entryId)) return fail(NOT_FOUND);
  const { error } = await admin.rpc("delete_progress_entry", { p_teacher: teacherId, p_entry: entryId });
  return error ? explain("delete note", error) : { ok: true };
}

export interface ReportInput {
  studentId: string;
  activityId: string;
  year: number;
  term: number;
  activityLevel: string;
  reportDate: string;
  ratings: SkillRating[];
  remarks: string;
}

/** Saves the draft; with `publish`, also makes it visible to the student (only if it is complete). */
export async function saveReport(
  admin: Admin,
  teacherId: string,
  input: ReportInput,
  publish: boolean,
): Promise<Result<{ id: string; published: boolean }>> {
  if (!isUuid(input?.studentId) || !isUuid(input.activityId)) return fail(NOT_FOUND);
  if (!Number.isInteger(input.year) || !Number.isInteger(input.term)) return fail(friendlyProgressError({ message: "progress:bad_term" }));
  if (!isDay(input.reportDate)) return fail(friendlyProgressError({ message: "progress:bad_date" }));
  if (!Array.isArray(input.ratings)) return fail(friendlyProgressError({ message: "progress:bad_ratings" }));
  const slow = await limited(admin, teacherId);
  if (slow) return fail(slow);

  // Only the two known fields go any further, whatever the browser sent.
  const ratings = input.ratings.map((r) => ({ skill: text(r?.skill), level: text(r?.level) || null }));
  const { data: id, error } = await admin.rpc("save_term_report", {
    p_teacher: teacherId,
    p_student: input.studentId,
    p_activity: input.activityId,
    p_year: input.year,
    p_term: input.term,
    p_level: text(input.activityLevel),
    p_report_date: input.reportDate,
    p_ratings: ratings as unknown as Json,
    p_remarks: text(input.remarks),
  });
  if (error) return explain("save report", error);
  if (!publish) return { ok: true, id, published: false };

  const published = await setReportPublished(admin, teacherId, id, true);
  if (!published.ok) return fail(`Your draft is saved, but it isn't published. ${published.message}`);
  return { ok: true, id, published: true };
}

export async function setReportPublished(admin: Admin, teacherId: string, reportId: string, published: boolean): Promise<Result> {
  if (!isUuid(reportId)) return fail(NOT_FOUND);
  const { error } = await admin.rpc("set_term_report_published", { p_teacher: teacherId, p_report: reportId, p_published: published === true });
  return error ? explain("publish report", error) : { ok: true };
}

export async function deleteReportDraft(admin: Admin, teacherId: string, reportId: string): Promise<Result> {
  if (!isUuid(reportId)) return fail(NOT_FOUND);
  const { error } = await admin.rpc("delete_term_report_draft", { p_teacher: teacherId, p_report: reportId });
  return error ? explain("delete draft", error) : { ok: true };
}

/**
 * For account deletion, on both paths. Throws if it fails, so the deletion stops and can be retried.
 * If migration 0029 hasn't been run there is nothing to remove, so it does nothing.
 */
export async function removeUserProgress(admin: Admin, userId: string): Promise<void> {
  const { error } = await admin.rpc("delete_user_progress", { p_user: userId });
  if (error && !isSetupMissing(error)) throw new Error(`remove progress records: ${error.message}`);
}
