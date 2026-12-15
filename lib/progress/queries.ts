import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";
import { isUuid } from "@/lib/messages/rules";
import { getDisplayNames } from "@/lib/messages/queries";
import { isSetupMissing, readRatings, type AchievementLevel, type Period, type SkillRating } from "@/lib/progress/rules";

// What the progress pages read. Notes and reports are read AS THE SIGNED-IN PERSON, so row-level security
// applies: a coach only gets back what they wrote, a student only their own notes and published reports, an
// administrator everything. Names are then looked up only for people on rows the caller was allowed to read.

type EntryRow = Database["public"]["Tables"]["progress_entries"]["Row"];
type ReportRow = Database["public"]["Tables"]["term_reports"]["Row"];
export type RosterRow = Database["public"]["Functions"]["progress_roster"]["Returns"][number];

/** Shown where the coach's account no longer exists. */
const FORMER_COACH = "Former coach";

/** Thrown when migration 0029 hasn't been run; the pages show a plain message instead of failing. */
export class ProgressNotSetUp extends Error {}

function check(step: string, error: { code?: string; message: string } | null) {
  if (!error) return;
  if (isSetupMissing(error)) throw new ProgressNotSetUp();
  throw new Error(`[progress] ${step}: ${error.message}`);
}

export interface EntryView {
  id: string;
  studentId: string;
  studentName: string;
  activityId: string | null;
  activityTitle: string;
  coachName: string;
  date: string;
  skill: string | null;
  level: AchievementLevel | null;
  note: string;
}

export interface ReportSummary extends Period {
  id: string;
  studentId: string;
  studentName: string;
  activityId: string | null;
  activityTitle: string;
  coachName: string;
  status: "draft" | "published";
  reportDate: string;
}

export interface ReportView extends ReportSummary {
  schoolName: string | null;
  activityLevel: string | null;
  ratings: SkillRating[];
  remarks: string;
}

const nameOf = (names: Map<string, string>, id: string | null, otherwise: string) => (id && names.get(id)) || otherwise;

async function toEntries(rows: EntryRow[]): Promise<EntryView[]> {
  const names = await getDisplayNames(rows.flatMap((r) => [r.student_id, r.teacher_id ?? ""]));
  return rows.map((r) => ({
    id: r.id,
    studentId: r.student_id,
    studentName: nameOf(names, r.student_id, "Student"),
    activityId: r.activity_id,
    activityTitle: r.activity_title,
    coachName: nameOf(names, r.teacher_id, FORMER_COACH),
    date: r.entry_date,
    skill: r.skill,
    level: r.level,
    note: r.note,
  }));
}

async function toReports(rows: ReportRow[]): Promise<ReportView[]> {
  const names = await getDisplayNames(rows.flatMap((r) => [r.student_id, r.teacher_id ?? ""]));
  return rows.map((r) => ({
    id: r.id,
    studentId: r.student_id,
    studentName: nameOf(names, r.student_id, "Student"),
    activityId: r.activity_id,
    activityTitle: r.activity_title,
    coachName: nameOf(names, r.teacher_id, FORMER_COACH),
    year: r.year,
    term: r.term,
    status: r.status,
    reportDate: r.report_date,
    schoolName: r.school_name,
    activityLevel: r.activity_level,
    ratings: readRatings(r.ratings),
    remarks: r.remarks,
  }));
}

/** The signed-in coach's current students, one row per enrolment. Decided by the database. */
export async function getRoster(teacherId: string): Promise<RosterRow[]> {
  const { data, error } = await createAdminClient().rpc("progress_roster", { p_teacher: teacherId });
  check("list students", error);
  return data ?? [];
}

interface Scope {
  studentId?: string;
  teacherId?: string;
  activityId?: string;
}

export async function listEntries(scope: Scope, limit = 50): Promise<EntryView[]> {
  let query = (await createClient()).from("progress_entries").select("*");
  if (scope.studentId) query = query.eq("student_id", scope.studentId);
  if (scope.teacherId) query = query.eq("teacher_id", scope.teacherId);
  if (scope.activityId) query = query.eq("activity_id", scope.activityId);
  const { data, error } = await query
    .order("entry_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit)
    .returns<EntryRow[]>();
  check("list notes", error);
  return toEntries(data ?? []);
}

export async function listReports(
  scope: Scope & { status?: "draft" | "published"; period?: Period },
  range: { from: number; size: number } = { from: 0, size: 200 },
): Promise<ReportView[]> {
  let query = (await createClient()).from("term_reports").select("*");
  if (scope.studentId) query = query.eq("student_id", scope.studentId);
  if (scope.teacherId) query = query.eq("teacher_id", scope.teacherId);
  if (scope.activityId) query = query.eq("activity_id", scope.activityId);
  if (scope.status) query = query.eq("status", scope.status);
  if (scope.period) query = query.eq("year", scope.period.year).eq("term", scope.period.term);
  const { data, error } = await query
    .order("year", { ascending: false })
    .order("term", { ascending: false })
    .order("updated_at", { ascending: false })
    .order("id")
    .range(range.from, range.from + range.size - 1)
    .returns<ReportRow[]>();
  check("list reports", error);
  return toReports(data ?? []);
}

/** One report, or null if it doesn't exist or the caller may not read it (the two look the same). */
export async function getReport(id: string): Promise<ReportView | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await (await createClient()).from("term_reports").select("*").eq("id", id).returns<ReportRow[]>();
  check("read report", error);
  return (await toReports(data ?? []))[0] ?? null;
}

/** Totals for the administrator's overview. */
export async function countReports(): Promise<{ published: number; drafts: number; notes: number }> {
  const supabase = await createClient();
  const [published, drafts, notes] = await Promise.all([
    supabase.from("term_reports").select("id", { count: "exact", head: true }).eq("status", "published"),
    supabase.from("term_reports").select("id", { count: "exact", head: true }).eq("status", "draft"),
    supabase.from("progress_entries").select("id", { count: "exact", head: true }),
  ]);
  return { published: published.count ?? 0, drafts: drafts.count ?? 0, notes: notes.count ?? 0 };
}

export interface MarkedAssignment {
  id: string;
  title: string;
  lessonTitle: string | null;
  grade: number;
  maxScore: number;
  feedback: string | null;
  gradedAt: string | null;
}

/** The student's marked lesson assignments. These already exist; they are shown here, not copied. */
export async function listMarkedAssignments(studentId: string): Promise<MarkedAssignment[]> {
  const { data } = await (await createClient())
    .from("assignment_submissions")
    .select("id, grade, feedback, graded_at, assignments(title, max_score, lessons(title))")
    .eq("student_id", studentId)
    .not("graded_at", "is", null)
    .order("graded_at", { ascending: false })
    .limit(20)
    .returns<
      {
        id: string;
        grade: number | null;
        feedback: string | null;
        graded_at: string | null;
        assignments: { title: string; max_score: number; lessons: { title: string } | null } | null;
      }[]
    >();
  return (data ?? []).flatMap((s) =>
    s.grade === null || !s.assignments
      ? []
      : [{
          id: s.id,
          title: s.assignments.title,
          lessonTitle: s.assignments.lessons?.title ?? null,
          grade: Number(s.grade),
          maxScore: s.assignments.max_score,
          feedback: s.feedback,
          gradedAt: s.graded_at,
        }],
  );
}

/** Runs a page's reads; null means migration 0029 hasn't been run on this database. */
export async function whenSetUp<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (err) {
    if (err instanceof ProgressNotSetUp) {
      console.error("[progress] DATABASE SETUP INCOMPLETE: run supabase/migrations/0029_progress_and_term_reports.sql.");
      return null;
    }
    throw err;
  }
}
