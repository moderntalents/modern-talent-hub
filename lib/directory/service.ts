// The student's teacher/coach directory: list, search, page and look up one person.
//
// `studentId` must come from the signed-in session on the server (see lib/directory/actions.ts and
// the pages), never from the browser. WHO is listed is decided entirely by the database function
// student_directory() (migrations 0021 and 0023): approved teachers who finished account setup and have
// something published, for a student who finished account setup, on every call; this file only tidies the
// input and shapes the rows. Like the messaging service it takes the service-role client as a parameter so
// the tests can run the same code against a real Postgres.

import type { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/messages/rules";
import {
  DIRECTORY_PAGE_SIZE,
  avatarSrc,
  decodeCursor,
  encodeCursor,
  parseSearch,
  parseScope,
  roleLabel,
  scopeToArgs,
  searchedCategory,
  type DirectoryScope,
  type DirectoryTeacher,
} from "@/lib/directory/rules";

type Admin = ReturnType<typeof createAdminClient>;

type Row = {
  teacher_id: string;
  sort_name: string;
  full_name: string;
  avatar_url: string | null;
  specialty: string | null;
  bio: string | null;
  kind: string | null;
  activities: { id: string; title: string }[] | null;
  subjects?: { id: string; name: string }[] | null;
  conversation_id: string | null;
  can_message: boolean | null;
};

function toTeacher(row: Row, supabaseUrl: string | undefined): DirectoryTeacher {
  return {
    id: row.teacher_id,
    name: row.full_name,
    sortName: row.sort_name,
    avatarSrc: avatarSrc(row.avatar_url, row.teacher_id, supabaseUrl),
    role: roleLabel(row.kind),
    specialty: row.specialty?.trim() || null,
    bio: row.bio?.trim() || null,
    activities: Array.isArray(row.activities) ? row.activities : [],
    subjects: Array.isArray(row.subjects) ? row.subjects : [],
    conversationId: row.conversation_id,
    canMessage: row.can_message === true,
  };
}

/** The database returns at most 51 rows a call; this many calls is far more coaches than one category has. */
const MATCH_BATCH = 50;
const MAX_MATCH_BATCHES = 20;

type Matches = { terms: string[]; offer: string | null; subject: string | null; activities: string[] | null };

/** Everyone who matches, or null if the database couldn't be read. */
async function allMatches(admin: Admin, studentId: string, m: Matches): Promise<Row[] | null> {
  const rows: Row[] = [];
  for (let i = 0; i < MAX_MATCH_BATCHES; i++) {
    const last = rows[rows.length - 1];
    const { data, error } = await admin.rpc("student_directory", {
      p_student: studentId,
      p_terms: m.terms,
      p_limit: MATCH_BATCH,
      p_after_name: last?.sort_name ?? null,
      p_after_id: last?.teacher_id ?? null,
      p_teacher: null,
      p_offer: m.offer,
      p_subject: m.subject,
      p_activities: m.activities,
    });
    if (error) {
      console.error("[directory] student_directory failed:", error.message);
      return null;
    }
    const batch = (data ?? []) as Row[];
    rows.push(...batch);
    if (batch.length < MATCH_BATCH) return rows;
  }
  console.warn("[directory] category search stopped at", rows.length, "people");
  return rows;
}

const byName = (a: { sort_name: string; teacher_id: string }, b: { sort_name: string; teacher_id: string }) =>
  a.sort_name.localeCompare(b.sort_name, "en") || (a.teacher_id < b.teacher_id ? -1 : a.teacher_id > b.teacher_id ? 1 : 0);

/**
 * A search that names a whole category ("martial arts"): everyone with a published activity in it, plus
 * everyone the words match anyway (a specialty, a title). The database knows an activity's type but has no
 * search on its category's name, so the two lists are joined here, each person once. Both lists come from
 * student_directory() with the page's own scope, so who may be seen is decided exactly as for any search.
 */
async function categorySearchPage(
  admin: Admin,
  studentId: string,
  scope: Matches,
  categoryActivities: string[],
  after: { name: string; id: string } | null,
  pageSize: number,
  supabaseUrl: string | undefined,
): Promise<DirectoryPage> {
  const [inCategory, byWords] = await Promise.all([
    allMatches(admin, studentId, { ...scope, terms: [], activities: scope.activities ?? categoryActivities }),
    allMatches(admin, studentId, scope),
  ]);
  if (!inCategory || !byWords) return { ok: false, message: DIRECTORY_UNAVAILABLE };
  const people = [...new Map([...inCategory, ...byWords].map((r) => [r.teacher_id, r])).values()].sort(byName);
  const rest = after ? people.filter((r) => byName(r, { sort_name: after.name, teacher_id: after.id }) > 0) : people;
  const page = rest.slice(0, pageSize).map((r) => toTeacher(r, supabaseUrl));
  const last = page[page.length - 1];
  return {
    ok: true,
    teachers: page,
    nextCursor: rest.length > pageSize && last ? encodeCursor({ name: last.sortName, id: last.id }) : null,
  };
}

export type DirectoryPage =
  | { ok: true; teachers: DirectoryTeacher[]; nextCursor: string | null }
  | { ok: false; message: string };

export const DIRECTORY_UNAVAILABLE = "We couldn't load your teachers and coaches right now. Please try again.";

/**
 * One page of the teachers/coaches students may find, optionally narrowed by a search (name, subject,
 * activity or specialty) and by what they offer (`scope`: all teachers, all coaches, one subject, one
 * activity), in name order. `cursor` is the `nextCursor` of the previous page. Never returns more than
 * `pageSize` people, so the browser is never handed the whole list.
 */
export async function listDirectory(
  admin: Admin,
  studentId: string,
  options: { query?: unknown; cursor?: unknown; pageSize?: number; scope?: DirectoryScope; supabaseUrl?: string } = {},
): Promise<DirectoryPage> {
  if (!isUuid(studentId)) return { ok: true, teachers: [], nextCursor: null };
  const args = scopeToArgs(parseScope(options.scope));
  if (args.nobody) return { ok: true, teachers: [], nextCursor: null };
  const pageSize = Math.min(Math.max(Math.floor(options.pageSize ?? DIRECTORY_PAGE_SIZE), 1), 50);
  const after = options.cursor ? decodeCursor(options.cursor) : null;
  // A cursor that isn't one of ours restarts from the top rather than failing.

  const terms = parseSearch(options.query);
  const category = searchedCategory(options.query);
  if (category) {
    const wanted = scopeToArgs({ categoryId: category.id });
    const inCategory = wanted.nobody ? [] : (wanted.activities ?? []);
    // Inside another category's activity (Football + "martial arts") the words alone decide, as before.
    if (!args.activities || args.activities.every((a) => inCategory.includes(a))) {
      const scope = { terms, offer: args.offer, subject: args.subject, activities: args.activities };
      return categorySearchPage(admin, studentId, scope, inCategory, after, pageSize, options.supabaseUrl);
    }
  }

  const { data, error } = await admin.rpc("student_directory", {
    p_student: studentId,
    p_terms: terms,
    p_limit: pageSize + 1,
    p_after_name: after?.name ?? null,
    p_after_id: after?.id ?? null,
    p_teacher: null,
    p_offer: args.offer,
    p_subject: args.subject,
    p_activities: args.activities,
  });
  if (error) {
    console.error("[directory] student_directory failed:", error.message);
    return { ok: false, message: DIRECTORY_UNAVAILABLE };
  }

  const rows = (data ?? []) as Row[];
  const page = rows.slice(0, pageSize).map((r) => toTeacher(r, options.supabaseUrl));
  const last = page[page.length - 1];
  return {
    ok: true,
    teachers: page,
    nextCursor: rows.length > pageSize && last ? encodeCursor({ name: last.sortName, id: last.id }) : null,
  };
}

/**
 * One teacher/coach, only if THIS student may find them (same rule as the list). Anyone else —
 * an unapproved teacher, one with nothing published, a student, an id that doesn't exist — gives the
 * same answer: null. So a profile address can't be used to find out who exists on the platform.
 */
export async function getDirectoryTeacher(
  admin: Admin,
  studentId: string,
  teacherId: string,
  options: { supabaseUrl?: string } = {},
): Promise<DirectoryTeacher | null> {
  if (!isUuid(studentId) || !isUuid(teacherId)) return null;
  const { data, error } = await admin.rpc("student_directory", {
    p_student: studentId,
    p_terms: [],
    p_limit: 1,
    p_after_name: null,
    p_after_id: null,
    p_teacher: teacherId,
    p_offer: null,
    p_subject: null,
    p_activities: null,
  });
  if (error) {
    console.error("[directory] could not load a teacher profile:", error.message);
    return null;
  }
  const row = ((data ?? []) as Row[])[0];
  return row ? toTeacher(row, options.supabaseUrl) : null;
}
