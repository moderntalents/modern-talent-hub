// The Revision & Practice Centre's server side.
//
// Every function assumes the CALLER has already been identified from their login (lib/revision/actions.ts and
// lib/revision/pages.ts): a person's id is never taken from the browser. Who may see or do what is decided
// inside the database (supabase/migrations/0038_revision_centre.sql). It takes the service-role client as a
// parameter so the tests can run the same code against a real Postgres.

import type { createAdminClient } from "@/lib/supabase/admin";
import { isGradeCode } from "@/lib/education";
import { isUuid } from "@/lib/messages/rules";
import { IMAGE_BUCKET, isFigure, isImagePath } from "@/lib/revision/figures";
import { isReligious } from "@/lib/revision/faith";
import { markAnswer } from "@/lib/revision/marking";
import { isLittleGrade } from "@/lib/revision/speech";
import {
  ASSESSMENT_KINDS, DIFFICULTIES, EXAM, KINDS, MINUTES_PER_QUESTION, endOfDay, friendlyRevisionError, isRevisionMissing, reasonOf,
  type AnswerKey, type Attempt, type CatalogueSubject, type Difficulty, type ManagedQuestion, type ManagedTopic, type Mode, type MyProgress,
  type Paper, type QuestionData, type QuestionKind, type Response, type ResultRow, type SetPaper, type StudentProgress, type TopicRow,
} from "@/lib/revision/rules";

export type Admin = ReturnType<typeof createAdminClient>;
export type Result<T extends object = object> = ({ ok: true } & T) | { ok: false; message: string; reason?: string };

const fail = (reason: string) => ({ ok: false, message: friendlyRevisionError(`revision:${reason}`), reason }) as const;

/** Thrown when migration 0038 hasn't been run; the pages show a plain message instead of failing. */
export class RevisionNotSetUp extends Error {}

type RpcError = { code?: string; message: string };
export async function call<T>(admin: Admin, fn: string, args: Record<string, unknown>): Promise<T> {
  // The functions of 0038 all return JSON, described by the types in rules.ts rather than in the generated types.
  const client = admin as unknown as { rpc(fn: string, args: object): PromiseLike<{ data: unknown; error: RpcError | null }> };
  const { data, error } = await client.rpc(fn, args);
  if (error) {
    if (isRevisionMissing(error)) throw new RevisionNotSetUp();
    throw new Error(error.message);
  }
  return data as T;
}

/** Runs a change; anything the database refuses comes back as a message for the person. */
async function attempt<T extends object>(step: string, run: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, ...(await run()) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const reason = reasonOf(message);
    if (!reason) console.error(`[revision] ${step} failed:`, message);
    return { ok: false, message: friendlyRevisionError(message), reason: reason ?? undefined };
  }
}

// ---- Students ------------------------------------------------------------------------------------------

export const getCatalogue = (admin: Admin, grade: string) => call<CatalogueSubject[]>(admin, "revision_catalogue", { p_grade: grade });
export const getTopics = (admin: Admin, studentId: string, grade: string, subjectId: string | null = null) =>
  call<TopicRow[]>(admin, "revision_topic_list", { p_grade: grade, p_subject: subjectId, p_student: studentId });
export const getPapers = (admin: Admin, grade: string) => call<Paper[]>(admin, "revision_papers", { p_grade: grade });
export const getMyResults = (admin: Admin, studentId: string, limit: number, offset: number) =>
  call<ResultRow[]>(admin, "revision_my_results", { p_student: studentId, p_limit: limit, p_offset: offset });

export const getMyAssignments = (admin: Admin, studentId: string) => call<SetPaper[]>(admin, "revision_my_assignments", { p_student: studentId });

/** Also finishes any timed test whose time ran out while the student was away. */
export async function getMyProgress(admin: Admin, studentId: string): Promise<MyProgress> {
  const read = () => call<MyProgress>(admin, "revision_my_progress", { p_student: studentId });
  const progress = await read();
  const expired = progress.unfinished.filter((a) => a.expired);
  if (!expired.length) return progress;
  for (const a of expired) await submitAttempt(admin, studentId, a.id);
  return read();
}

/** Generous on purpose (there is no question limit): it only stops a program hammering the button. */
export const START_LIMIT = { max: 200, seconds: 3600 } as const;

export interface StartInput {
  requestId: string;
  mode: Mode;
  grade?: string;
  subjectId?: string | null;
  topicId?: string | null;
  assessmentId?: string | null;
  difficulty?: Difficulty | null;
  count?: number;
}

export async function startAttempt(admin: Admin, studentId: string, input: StartInput): Promise<Result<{ id: string }>> {
  const id = (v: unknown) => (isUuid(v as string) ? (v as string) : null);
  if (!id(input?.requestId)) return fail("bad_mode");
  const { mode } = input;
  if (mode === "topic" ? !id(input.topicId) : mode === "assessment" ? !id(input.assessmentId) : !isGradeCode(input.grade)) return fail("bad_mode");
  // PP1 and PP2 keep Christian and Islamic questions in one subject, so there only one topic, or a paper a teacher made, may be started.
  if (mode !== "topic" && mode !== "assessment" && isLittleGrade(input.grade) && id(input.subjectId)) {
    const found = await attempt("find subject", async () => ({ subject: (await getCatalogue(admin, input.grade!)).find((x) => x.id === input.subjectId) }));
    if (!found.ok) return found;
    if (isReligious(found.subject?.name)) return { ok: false, message: "Please choose CRE or IRE, and then a topic." };
  }
  const count = mode === "exam" ? EXAM.questions : Math.min(50, Math.max(5, Math.round(Number(input.count)) || 10));
  const { data: allowed, error } = await admin.rpc("hit_rate_limit", {
    p_key: `revision:${studentId}`, p_max: START_LIMIT.max, p_window_seconds: START_LIMIT.seconds,
  });
  if (error || allowed !== true) return { ok: false, message: "You're going a bit fast. Please wait a few minutes and try again." };
  return attempt("start test", async () => ({
    id: await call<string>(admin, "revision_start_attempt", {
      p_student: studentId,
      p_request: input.requestId,
      p_mode: mode,
      p_grade: isGradeCode(input.grade) ? input.grade : null,
      p_subject: id(input.subjectId),
      p_topic: id(input.topicId),
      p_difficulty: DIFFICULTIES.some((d) => d.id === input.difficulty) ? input.difficulty : null,
      p_count: count,
      p_minutes: mode === "exam" ? EXAM.minutes : mode === "timed" ? Math.ceil(count * MINUTES_PER_QUESTION) : null,
      p_assessment: id(input.assessmentId),
    }),
  }));
}

export async function getAttempt(admin: Admin, studentId: string, attemptId: string): Promise<Attempt | null> {
  if (!isUuid(attemptId)) return null;
  return call<Attempt | null>(admin, "revision_get_attempt", { p_student: studentId, p_attempt: attemptId });
}

export async function saveAnswer(admin: Admin, studentId: string, attemptId: string, position: number, response: Response): Promise<Result> {
  if (!isUuid(attemptId) || !Number.isInteger(position)) return fail("bad_answer");
  return attempt("save answer", async () => {
    await call(admin, "revision_save_answer", { p_student: studentId, p_attempt: attemptId, p_position: position, p_response: response ?? null });
    return {};
  });
}

type ToMark = { position: number; marks: number; kind: QuestionKind; response: Response; answer_key: AnswerKey; prompt?: string };

/** Closes, marks and records the test. Safe to repeat: a second tap, or a retry after a lost connection, changes nothing. */
export async function submitAttempt(admin: Admin, studentId: string, attemptId: string): Promise<Result> {
  if (!isUuid(attemptId)) return fail("not_found");
  return attempt("submit test", async () => {
    const items = await call<ToMark[] | null>(admin, "revision_close_attempt", { p_student: studentId, p_attempt: attemptId });
    if (items) {
      const marks = items.map((i) => ({ position: i.position, ...markAnswer(i.kind, i.answer_key, i.response, i.marks, i.prompt) }));
      await call(admin, "revision_finish_attempt", { p_student: studentId, p_attempt: attemptId, p_marks: marks });
    }
    return {};
  });
}

/** For account deletion, on both paths. Throws if it fails, so the deletion stops and can be retried. */
export async function removeUserRevision(admin: Admin, userId: string): Promise<void> {
  try {
    await call(admin, "delete_user_revision", { p_user: userId });
  } catch (err) {
    if (!(err instanceof RevisionNotSetUp)) throw new Error(`remove practice results: ${(err as Error).message}`);
  }
}

// ---- Teachers and administrators -----------------------------------------------------------------------

export interface ManageHome {
  admin: boolean;
  manage: boolean;
  counts: Partial<Record<string, number>> | null;
  to_mark: number;
}
export const getManageHome = (admin: Admin, actor: string) => call<ManageHome>(admin, "revision_manage_home", { p_actor: actor });

export interface ApprovalSettings { mode: "manual" | "automatic"; by: string | null; at: string | null; approved: number; waiting: number }
/** Null when migration 0040 hasn't been run yet: approval is then manual, as before. */
export const getApprovalSettings = (admin: Admin, actor: string) =>
  call<ApprovalSettings>(admin, "revision_approval", { p_actor: actor }).catch((err) => { if (err instanceof RevisionNotSetUp) return null; throw err; });
export const setApprovalMode = (admin: Admin, actor: string, mode: ApprovalSettings["mode"]): Promise<Result> =>
  attempt("approval mode", async () => (await call(admin, "revision_set_approval", { p_admin: actor, p_mode: mode }), {}));

export interface QuestionFilter {
  status?: string | null;
  grade?: string | null;
  subjectId?: string | null;
  topicId?: string | null;
  origin?: string | null;
  search?: string | null;
}
export const listQuestions = (admin: Admin, actor: string, f: QuestionFilter, limit: number, offset: number) =>
  call<{ total: number; items: ManagedQuestion[] }>(admin, "revision_question_list", {
    p_actor: actor, p_status: f.status ?? null, p_grade: f.grade ?? null, p_subject: f.subjectId ?? null, p_topic: f.topicId ?? null,
    p_origin: f.origin ?? null, p_search: f.search?.slice(0, 100) ?? null, p_limit: limit, p_offset: offset,
  });
export interface SimilarRow { for: string; id: string; prompt: string; topic: string; status: ManagedQuestion["status"] }
/** Questions of the same subject and grade that look much like these: a warning for the reviewer. */
export const getSimilar = async (admin: Admin, actor: string, ids: string[]) => (ids.length ? call<SimilarRow[]>(admin, "revision_similar", { p_actor: actor, p_ids: ids }) : []);
export const getQuestion = (admin: Admin, actor: string, id: string) => call<ManagedQuestion | null>(admin, "revision_question", { p_actor: actor, p_id: id });
export const listManagedTopics = (admin: Admin, actor: string, grade: string | null, subjectId: string | null) =>
  call<ManagedTopic[]>(admin, "revision_manage_topics", { p_actor: actor, p_grade: grade, p_subject: subjectId });

/** Keeps only the fields we know, with the right types; null if it can't be a question. */
export function cleanQuestion(d: QuestionData): QuestionData | null {
  if (typeof d !== "object" || d === null || !KINDS.some((k) => k.id === d.kind) || !DIFFICULTIES.some((x) => x.id === d.difficulty)) return null;
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const marks = Number(d.marks);
  if (!Number.isInteger(marks) || marks < 1 || marks > 20 || text(d.prompt, 4000).length < 3 || text(d.explanation, 4000).length < 3) return null;
  if (d.figure && !isFigure(d.figure)) return null;
  const list = (v: unknown) => (Array.isArray(v) ? v : []);
  return {
    kind: d.kind, difficulty: d.difficulty, marks, exam_style: d.exam_style === true, figure: d.figure ?? null,
    prompt: text(d.prompt, 4000), explanation: text(d.explanation, 4000), common_mistake: text(d.common_mistake, 1000) || null,
    origin: d.origin === "official" ? "official" : "teacher", source_note: text(d.source_note, 500) || null,
    model_answer: text(d.model_answer, 4000) || null,
    options: list(d.options).slice(0, 4).map((o) => ({ text: text(o?.text, 500), correct: o?.correct === true })),
    accepted: list(d.accepted).slice(0, 30).map((a) => text(a, 200)).filter(Boolean),
    points: list(d.points).slice(0, 20).map((p) => ({
      text: text(p?.text, 500), marks: Math.round(Number(p?.marks)) || 0,
      keywords: list(p?.keywords).slice(0, 80).map((k) => text(k, 1000)).filter(Boolean),
    })),
  };
}

export async function saveQuestion(admin: Admin, actor: string, input: { id: string | null; version: number | null; topicId: string; data: QuestionData }): Promise<Result<{ id: string }>> {
  if (!isUuid(input?.topicId)) return fail("topic_missing");
  const data = cleanQuestion(input.data);
  if (!data || (input.id && !isUuid(input.id))) return fail("bad_question");
  return attempt("save question", async () => ({
    id: await call<string>(admin, "revision_save_question", { p_actor: actor, p_id: input.id ?? null, p_version: input.version ?? null, p_topic: input.topicId, p_data: data }),
  }));
}

export type ReviewAction = "approve" | "reject" | "retire" | "reopen";
export async function reviewQuestions(admin: Admin, actor: string, items: { id: string; version: number }[], action: ReviewAction, note: string): Promise<Result<{ done: number }>> {
  if (!Array.isArray(items) || !items.length || items.length > 100 || !items.every((i) => isUuid(i?.id) && Number.isInteger(i.version))) return fail("bad_question");
  return attempt("review questions", async () => ({
    done: await call<number>(admin, "revision_review_questions", {
      p_actor: actor, p_items: items.map(({ id, version }) => ({ id, version })), p_action: action, p_note: String(note ?? "").slice(0, 1000),
    }),
  }));
}

export interface TopicInput { subjectId: string; grade: string; strand: string; subStrand: string; topic: string; outcomes: string[] }
export async function saveTopic(admin: Admin, actor: string, t: TopicInput): Promise<Result<{ id: string }>> {
  if (!isUuid(t?.subjectId) || !isGradeCode(t.grade)) return fail("grade_mismatch");
  const s = (v: unknown) => String(v ?? "").trim().slice(0, 120);
  return attempt("save topic", async () => ({
    id: await call<string>(admin, "revision_save_topic", {
      p_actor: actor, p_subject: t.subjectId, p_grade: t.grade, p_strand: s(t.strand), p_sub_strand: s(t.subStrand), p_topic: s(t.topic),
      p_outcomes: (Array.isArray(t.outcomes) ? t.outcomes : []).slice(0, 20).map((o) => String(o).trim().slice(0, 300)).filter(Boolean),
    }),
  }));
}

export interface AssessmentRow { id: string; title: string; kind: string; status: "draft" | "published"; grade_code: string; subject: string; duration_minutes: number | null; can_edit: boolean; can_assign: boolean; assigned: number; questions: number; taken: number }
export interface AssessmentFull { id: string; title: string; kind: string; status: string; subject_id: string; grade_code: string; duration_minutes: number | null; instructions: string | null; permission_note: string | null; created_by: string | null; question_ids: string[] }
export interface AssessmentInput { id: string | null; title: string; kind: string; subjectId: string; grade: string; minutes: number | null; instructions: string; permission: string; questionIds: string[] }
export const listAssessments = (admin: Admin, actor: string) => call<AssessmentRow[]>(admin, "revision_manage_assessments", { p_actor: actor });
export const getAssessment = (admin: Admin, actor: string, id: string) => call<AssessmentFull | null>(admin, "revision_assessment", { p_actor: actor, p_id: id });

export async function saveAssessment(admin: Admin, actor: string, a: AssessmentInput): Promise<Result<{ id: string }>> {
  const title = String(a?.title ?? "").trim();
  if (title.length < 3 || title.length > 150) return { ok: false, message: "Please give the test a title (3 to 150 letters)." };
  if (!ASSESSMENT_KINDS.some((k) => k.id === a.kind) || !isUuid(a.subjectId) || !isGradeCode(a.grade)) return fail("bad_question");
  const minutes = a.minutes === null ? null : Number(a.minutes);
  if (minutes !== null && !(Number.isInteger(minutes) && minutes >= 1 && minutes <= 240)) return { ok: false, message: "The time must be between 1 and 240 minutes." };
  const questions = [...new Set(Array.isArray(a.questionIds) ? a.questionIds : [])];
  if (!questions.length || questions.length > 100 || !questions.every((q) => isUuid(q))) return fail("no_questions");
  return attempt("save assessment", async () => ({
    id: await call<string>(admin, "revision_save_assessment", {
      p_actor: actor, p_id: a.id ?? null,
      p_data: { title, kind: a.kind, subject_id: a.subjectId, grade_code: a.grade, duration_minutes: minutes, instructions: String(a.instructions ?? "").slice(0, 2000), permission_note: String(a.permission ?? "").slice(0, 500), question_ids: questions },
    }),
  }));
}
export const publishAssessment = (admin: Admin, actor: string, id: string, on: boolean): Promise<Result> =>
  attempt("publish assessment", async () => (await call(admin, "revision_publish_assessment", { p_actor: actor, p_id: id, p_on: on }), {}));

export interface AssignStudent {
  id: string; name: string; grade_code: string | null; assigned_at: string | null; due_at: string | null; can_change: boolean;
  attempt_id: string | null; done_at: string | null; late: boolean; percent: number | null;
}
export interface AssignmentList { title: string; grade_code: string; published: boolean; students: AssignStudent[] }
export const getAssignments = (admin: Admin, actor: string, id: string) => call<AssignmentList | null>(admin, "revision_assignment_list", { p_actor: actor, p_assessment: id });
/** `due` is a day such as 2027-01-31, or nothing. The paper is due at the end of that day in Kenya. */
export async function assignPaper(admin: Admin, actor: string, id: string, studentIds: string[], due: string | null): Promise<Result<{ done: number }>> {
  if (!isUuid(id)) return fail("not_found");
  if (!Array.isArray(studentIds) || !studentIds.length || studentIds.length > 300 || !studentIds.every((x) => isUuid(x))) return fail("no_students");
  const until = endOfDay(due);
  if (until === undefined) return fail("bad_date");
  return attempt("assign paper", async () => ({ done: await call<number>(admin, "revision_assign", { p_actor: actor, p_assessment: id, p_students: studentIds, p_due: until }) }));
}
export async function unassignPaper(admin: Admin, actor: string, id: string, studentId: string): Promise<Result> {
  if (!isUuid(id) || !isUuid(studentId)) return fail("not_found");
  return attempt("unassign paper", async () => (await call(admin, "revision_unassign", { p_actor: actor, p_assessment: id, p_student: studentId }), {}));
}

export interface StaffAttempt extends Attempt { student_id: string; student_name: string; changes: { position: number; first_marks: number | null; by: string | null; at: string }[] }
/** One finished test with every answer, for the student's own teacher or an administrator. */
export const getStaffAttempt = async (admin: Admin, actor: string, attemptId: string) =>
  isUuid(attemptId) ? call<StaffAttempt | null>(admin, "revision_staff_attempt", { p_actor: actor, p_attempt: attemptId }) : null;

export interface MarkingRow {
  id: string; marks: number; marks_awarded: number; feedback: string | null; grade_code: string; student_name: string | null;
  question: Attempt["items"][number]["question"]; answer_key: AnswerKey; response: { text: string } | null;
  /** Why the computer wants a teacher to look; nothing for a long answer, which always comes here. */
  why?: string;
}
export async function getMarkingQueue(admin: Admin, actor: string): Promise<MarkingRow[]> {
  const rows = await call<MarkingRow[]>(admin, "revision_marking_queue", { p_actor: actor, p_limit: 20 });
  return rows.map((r) => ({ ...r, why: markAnswer(r.question.kind, r.answer_key, r.response, r.marks, r.question.prompt).why }));
}
export async function markWrittenAnswer(admin: Admin, actor: string, itemId: string, marks: number, feedback: string): Promise<Result> {
  if (!isUuid(itemId) || !Number.isFinite(marks)) return fail("bad_marks");
  return attempt("mark answer", async () => (await call(admin, "revision_mark_answer", { p_actor: actor, p_item: itemId, p_marks: marks, p_feedback: String(feedback ?? "") }), {}));
}

export interface Insights {
  topics: { id: string; name: string; subject: string; students: number; answers: number; percent: number | null }[];
  questions: { id: string; prompt: string; topic: string; students: number; percent: number; common_mistake: string | null; wrong_choice: string | null }[];
}
/** Deletes pictures that no question and no student's test uses any more. Returns how many went. */
export async function removeUnusedPictures(admin: Admin): Promise<number> {
  const paths = (await call<string[]>(admin, "revision_unused_pictures", {})).filter(isImagePath);
  if (paths.length === 0) return 0;
  const { error } = await admin.storage.from(IMAGE_BUCKET).remove(paths);
  if (error) throw new Error(`remove unused pictures: ${error.message}`);
  return paths.length;
}
export const getInsights = (admin: Admin, actor: string, grade: string, subjectId: string | null) =>
  call<Insights>(admin, "revision_insights", { p_actor: actor, p_grade: grade, p_subject: subjectId });
export interface StudentRow { id: string; name: string; grade_code: string | null; tests: number; average: number | null; last_at: string }
export const getStudents = (admin: Admin, actor: string, limit: number, offset: number) =>
  call<StudentRow[]>(admin, "revision_students", { p_actor: actor, p_limit: limit, p_offset: offset });
export const getStudentReport = (admin: Admin, actor: string, studentId: string) =>
  call<(StudentProgress & { name: string }) | null>(admin, "revision_student_report", { p_actor: actor, p_student: studentId });

export interface EditorRow { id: string; name: string; specialty: string | null; on: boolean }
export const listEditors = (admin: Admin, actor: string) => call<EditorRow[]>(admin, "revision_editor_list", { p_admin: actor });
export const setEditor = (admin: Admin, actor: string, teacherId: string, on: boolean): Promise<Result> =>
  attempt("question access", async () => (await call(admin, "revision_set_editor", { p_admin: actor, p_teacher: teacherId, p_on: on }), {}));

export interface Decision { key: string; decision: "approved" | "rejected"; fingerprint: string; at: string; by: string; note: string | null }
export interface CarriedRow { key: string; decision: Decision["decision"]; state: "ready" | "decided" | "different" | "missing"; id: string | null; prompt: string | null; grade_code: string | null; subject: string | null; topic: string | null }
/** Decisions made on the practice site. Looking changes nothing. */
// The database takes at most 1,000 decisions in one go, so they are sent in parts. Bringing one in twice changes nothing.
const DECISIONS_AT_ONCE = 500;
async function sendDecisions(admin: Admin, actor: string, decisions: Decision[], apply: boolean): Promise<{ done: number; items: CarriedRow[] }> {
  const all: { done: number; items: CarriedRow[] } = { done: 0, items: [] };
  for (let i = 0; i === 0 || i < decisions.length; i += DECISIONS_AT_ONCE) {
    const r = await call<{ done: number; items: CarriedRow[] }>(admin, "revision_carry_decisions", { p_admin: actor, p_items: decisions.slice(i, i + DECISIONS_AT_ONCE), p_apply: apply });
    all.done += r.done;
    all.items.push(...(r.items ?? []));
  }
  return all;
}
export const lookAtDecisions = (admin: Admin, actor: string, decisions: Decision[]) => sendDecisions(admin, actor, decisions, false);
export const carryDecisions = (admin: Admin, actor: string, decisions: Decision[]): Promise<Result<{ done: number }>> =>
  attempt("carry decisions", async () => ({ done: (await sendDecisions(admin, actor, decisions, true)).done }));

/** Puts questions in the review queue. None of them is approved here. */
export const importQuestions = (admin: Admin, actor: string, items: object[]): Promise<Result<{ added: number; skipped: number }>> =>
  attempt("import questions", async () => {
    const total = { added: 0, skipped: 0 };
    for (let i = 0; i < items.length; i += 100) {
      const r = await call<{ added: number; skipped: number }>(admin, "revision_import_questions", { p_admin: actor, p_items: items.slice(i, i + 100) });
      total.added += r.added;
      total.skipped += r.skipped;
    }
    return total;
  });
