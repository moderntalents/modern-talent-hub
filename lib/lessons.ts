import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

// What any student may see of a published lesson before opening it: never the video link, files or homework.
//
// The database lets a student read a priced lesson only once they have paid (0036), so lists and the page for a
// lesson that isn't paid for yet read here, on the server, and name each field. Opening a lesson always goes
// through the student's own login instead.

export interface LessonSummary {
  id: string;
  title: string;
  description: string | null;
  price: number;
  billing: string;
  hasVideo: boolean;
  subject: { id: string; name: string; order: number };
}

type Row = {
  id: string;
  title: string;
  description: string | null;
  price: number;
  billing: string;
  video_url: string | null;
  subject_id: string;
  subjects: { name: string; order_index: number } | null;
};

/** Published lessons of one subject, one teacher, or with one id, in the usual order. */
export async function getPublishedLessons(
  by: { subjectId: string } | { teacherId: string } | { lessonId: string },
  limit = 1000,
): Promise<LessonSummary[]> {
  const [column, value] =
    "subjectId" in by ? (["subject_id", by.subjectId] as const) : "teacherId" in by ? (["teacher_id", by.teacherId] as const) : (["id", by.lessonId] as const);
  const { data, error } = await createAdminClient()
    .from("lessons")
    .select("id, title, description, price, billing, video_url, subject_id, subjects(name, order_index)")
    .eq(column, value)
    .eq("status", "published")
    .order("order_index")
    .limit(limit)
    .returns<Row[]>();
  if (error) {
    console.error("[lessons] could not list published lessons:", error.message);
    return [];
  }
  return (data ?? []).map((l) => ({
    id: l.id,
    title: l.title,
    description: l.description,
    price: Number(l.price),
    billing: l.billing,
    hasVideo: !!l.video_url,
    subject: { id: l.subject_id, name: l.subjects?.name ?? "Lessons", order: l.subjects?.order_index ?? 0 },
  }));
}

/** Titles and prices for a student's own enrolments, including ones not paid for, ended or no longer published. */
export async function getLessonPrices(ids: string[]): Promise<Map<string, { title: string; price: number; billing: string }>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await createAdminClient().from("lessons").select("id, title, price, billing").in("id", ids);
  if (error) console.error("[lessons] could not read lesson prices:", error.message);
  return new Map((data ?? []).map((l) => [l.id, { title: l.title, price: Number(l.price), billing: l.billing }]));
}
