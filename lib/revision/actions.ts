"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AGE_GATE_MESSAGE, isAgeCleared } from "@/lib/age-gate";
import type { UserRole } from "@/lib/supabase/types";
import { isUuid } from "@/lib/messages/rules";
import { isAvatarType, AVATAR_EXTENSION, validateAvatarBytes } from "@/lib/avatars/rules";
import { IMAGE_BUCKET, isImagePath } from "@/lib/revision/figures";
import * as service from "@/lib/revision/service";
import { autoApprove, type AutoResult } from "@/lib/revision/auto";
import type { Difficulty, QuestionData, QuestionKind, Response } from "@/lib/revision/rules";

// What the browser can call. Each action works out WHO is asking from their login and checks the role and the
// age gate; whether that person may do this particular thing is decided in the database. Failures come back as
// { ok: false, message } rather than thrown errors, because production hides thrown server-action errors.

const fail = (message: string) => ({ ok: false, message }) as const;

async function run<T extends object>(
  step: string,
  roles: UserRole[],
  work: (admin: service.Admin, userId: string) => Promise<service.Result<T>>,
): Promise<service.Result<T>> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return fail("Please sign in again.");
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    if (!profile || !roles.includes(profile.role)) return fail("You don't have permission to do that.");
    if (profile.role !== "admin" && !(await isAgeCleared(user.id, profile.role))) return fail(AGE_GATE_MESSAGE);
    return await work(createAdminClient(), user.id);
  } catch (err) {
    console.error(`[revision] ${step} failed:`, err);
    return fail("Something went wrong. Please try again.");
  }
}

const refresh = (...paths: string[]) => paths.forEach((p) => revalidatePath(p, "layout"));
const STAFF: UserRole[] = ["teacher", "admin"];
async function asStaff<T extends object>(step: string, work: (admin: service.Admin, userId: string) => Promise<service.Result<T>>) {
  const result = await run(step, STAFF, work);
  if (result.ok) refresh("/teacher/revision", "/admin/revision", "/student/subjects/revision");
  return result;
}

// ---- Students ----
export async function startTest(input: service.StartInput) {
  return run("start test", ["student"], (admin, id) => service.startAttempt(admin, id, input));
}
export async function saveTestAnswer(attemptId: string, position: number, response: Response) {
  return run("save answer", ["student"], (admin, id) => service.saveAnswer(admin, id, attemptId, position, response));
}
export async function submitTest(attemptId: string) {
  const result = await run("submit test", ["student"], (admin, id) => service.submitAttempt(admin, id, attemptId));
  if (result.ok) refresh("/student/subjects/revision");
  return result;
}

// ---- Teachers and administrators ----
export async function saveQuestion(input: { id: string | null; version: number | null; topicId: string; data: QuestionData }) {
  return asStaff("save question", async (admin, id) => {
    const saved = await service.saveQuestion(admin, id, input);
    return saved.ok ? { ...saved, approved: (await autoApprove(admin, id, [saved.id])).approved === 1 } : saved;
  });
}
export async function reviewQuestions(items: { id: string; version: number }[], action: service.ReviewAction, note = "") {
  return asStaff("review questions", (admin, id) => service.reviewQuestions(admin, id, items, action, note));
}
export async function saveTopic(input: service.TopicInput) {
  return asStaff("save topic", (admin, id) => service.saveTopic(admin, id, input));
}
export async function saveAssessment(input: service.AssessmentInput) {
  return asStaff("save assessment", (admin, id) => service.saveAssessment(admin, id, input));
}
export async function publishAssessment(assessmentId: string, on: boolean) {
  return asStaff("publish assessment", (admin, id) => service.publishAssessment(admin, id, assessmentId, on === true));
}
export async function assignPaper(assessmentId: string, studentIds: string[], due: string | null) {
  return asStaff("assign paper", (admin, id) => service.assignPaper(admin, id, assessmentId, studentIds, due));
}
export async function unassignPaper(assessmentId: string, studentId: string) {
  return asStaff("unassign paper", (admin, id) => service.unassignPaper(admin, id, assessmentId, studentId));
}
export async function markWrittenAnswer(itemId: string, marks: number, feedback: string) {
  return asStaff("mark answer", (admin, id) => service.markWrittenAnswer(admin, id, itemId, marks, feedback));
}
export async function setQuestionAccess(teacherId: string, on: boolean) {
  return asStaff("question access", (admin, id) => service.setEditor(admin, id, teacherId, on === true));
}
export async function setApprovalMode(mode: "manual" | "automatic") {
  return asStaff("approval mode", (admin, id) => service.setApprovalMode(admin, id, mode));
}
/** Looks again at everything that is waiting. Does nothing in manual mode. */
export async function checkWaitingQuestions() {
  return asStaff<AutoResult>("check waiting questions", async (admin, id) => {
    if (!(await service.getManageHome(admin, id)).admin) return fail("You don't have permission to do that.");
    return { ok: true, ...(await autoApprove(admin, id, null, true)) };
  });
}
export async function addStarterQuestions() {
  return asStaff("starter questions", async (admin, id) => {
    const { startersToAdd } = await import("@/lib/revision/starter/decisions");
    return service.importQuestions(admin, id, startersToAdd());
  });
}
/** Repeats the decisions that came with the app. The browser sends nothing, so it can't add a question to them. */
export async function bringInDecisions() {
  return asStaff("bring in decisions", async (admin, id) => {
    const { DECISIONS } = await import("@/lib/revision/starter/decisions");
    return service.carryDecisions(admin, id, DECISIONS);
  });
}
/** Gives approved starter questions their stricter marking words. The browser sends nothing here either. */
export async function updateMarkingWords() {
  return asStaff("update marking", async (admin, id) => {
    if (!(await service.getManageHome(admin, id)).admin) return fail("You don't have permission to do that.");
    const [{ starterQuestions }, { DECISIONS }, { updateMarking }] = await Promise.all([import("@/lib/revision/starter"), import("@/lib/revision/starter/decisions"), import("@/lib/revision/marking-update")]);
    return updateMarking(admin, id, starterQuestions(), DECISIONS);
  });
}
export async function writeAiQuestions(input: { topicId: string; kind: QuestionKind; difficulty: Difficulty; count: number }) {
  return asStaff<{ added: number; skipped: number; approved: number }>("AI questions", async (admin, id) => {
    const { writeQuestions } = await import("@/lib/revision/ai");
    const topic = (await service.listManagedTopics(admin, id, null, null)).find((t) => t.id === input.topicId);
    if (!topic) return fail("Please choose a topic.");
    const written = await writeQuestions(admin, id, { topic, kind: input.kind, difficulty: input.difficulty, count: input.count });
    return written.ok ? { ...written, approved: (await autoApprove(admin, id, null)).approved } : written;
  });
}

/** Step 1 of adding a picture: a one-time upload link for a name the server picked. */
export async function prepareQuestionImage(contentType: string, size: number) {
  return asStaff<{ path: string; token: string }>("prepare picture", async (admin, id) => {
    if (!(await service.getManageHome(admin, id)).manage) return fail("You don't have permission to do that.");
    if (!isAvatarType(contentType)) return fail("Please choose a JPG, PNG or WebP picture.");
    if (!(size > 0 && size <= 1024 * 1024)) return fail("The picture must be smaller than 1 MB.");
    const path = `${crypto.randomUUID()}.${AVATAR_EXTENSION[contentType]}`;
    const { data, error } = await admin.storage.from(IMAGE_BUCKET).createSignedUploadUrl(path);
    if (error || !data) return fail("We couldn't start the upload. Please try again.");
    // Housekeeping once the reply has gone: a problem here must never get in the way of the upload.
    after(() => service.removeUnusedPictures(admin).catch((err) => console.error("[revision] unused pictures:", err)));
    return { ok: true, path, token: data.token };
  });
}
/** Step 2: checks what was really uploaded, and removes it if it isn't a picture. */
export async function checkQuestionImage(path: string) {
  return asStaff<{ path: string }>("check picture", async (admin, id) => {
    if (!(await service.getManageHome(admin, id)).manage || !isImagePath(path) || !isUuid(path.slice(0, 36))) return fail("You don't have permission to do that.");
    const bucket = admin.storage.from(IMAGE_BUCKET);
    const { data } = await bucket.download(path);
    if (!data) return fail("We couldn't find your picture. Please try again.");
    const check = validateAvatarBytes(new Uint8Array(await data.arrayBuffer()));
    if (check.ok) return { ok: true, path };
    await bucket.remove([path]);
    return fail(check.message);
  });
}
