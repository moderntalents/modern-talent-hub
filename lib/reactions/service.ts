// Love and Follow on a teacher/coach profile (migration 0033).
//
// `studentId` must come from the signed-in session on the server, never from the browser. The rules (once
// per person, never yourself, only coaches this student may find) are enforced by the database functions.
// Like the directory service it takes the service-role client as a parameter so the tests can run the same
// code against a real Postgres.

import type { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/messages/rules";

type Admin = ReturnType<typeof createAdminClient>;

export type ReactionKind = "love" | "follow";
export type CoachReactions = { loves: number; follows: number; loved: boolean; following: boolean };
export type ReactionResult = { ok: true; reactions: CoachReactions } | { ok: false; message: string };

export const REACTION_UNAVAILABLE = "We couldn't save that just now. Please try again.";
export const COACH_NOT_FOUND = "This teacher or coach isn't available any more.";

/** The totals, and this student's own two answers. null if they can't be shown: the profile then simply leaves the buttons out. */
export async function getCoachReactions(admin: Admin, studentId: string, coachId: string): Promise<CoachReactions | null> {
  if (!isUuid(studentId) || !isUuid(coachId)) return null;
  const { data, error } = await admin.rpc("coach_reaction_summary", { p_student: studentId, p_coach: coachId });
  if (error) {
    console.error("[reactions] could not load totals:", error.message);
    return null;
  }
  return data;
}

/** How many likes and followers a coach has, for coaches to see. Totals only, never who. null if they can't be read. */
export async function getCoachTotals(admin: Admin, coachId: string): Promise<{ likes: number; followers: number } | null> {
  const count = (kind: ReactionKind) =>
    admin.from("coach_reactions").select("coach_id", { count: "exact", head: true }).eq("coach_id", coachId).eq("kind", kind);
  const [likes, followers] = await Promise.all([count("love"), count("follow")]);
  const error = likes.error ?? followers.error;
  if (error) {
    console.error("[reactions] could not count:", error.message);
    return null;
  }
  return { likes: likes.count ?? 0, followers: followers.count ?? 0 };
}

/** Sets one answer to on or off. Asking twice for the same thing changes nothing. */
export async function setCoachReaction(
  admin: Admin,
  studentId: string,
  input: { coachId: unknown; kind: unknown; on: unknown },
): Promise<ReactionResult> {
  const { coachId, kind, on } = input;
  if (!isUuid(studentId) || !isUuid(coachId)) return { ok: false, message: COACH_NOT_FOUND };
  if ((kind !== "love" && kind !== "follow") || typeof on !== "boolean") return { ok: false, message: REACTION_UNAVAILABLE };
  const { data, error } = await admin.rpc("set_coach_reaction", {
    p_student: studentId,
    p_coach: coachId,
    p_kind: kind,
    p_on: on,
  });
  if (error) {
    console.error("[reactions] could not save:", error.message);
    return { ok: false, message: REACTION_UNAVAILABLE };
  }
  return data ? { ok: true, reactions: data } : { ok: false, message: COACH_NOT_FOUND };
}
