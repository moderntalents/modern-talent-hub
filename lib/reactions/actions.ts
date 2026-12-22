"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AGE_GATE_MESSAGE, isAgeCleared } from "@/lib/age-gate";
import { REACTION_UNAVAILABLE, setCoachReaction, type ReactionKind, type ReactionResult } from "@/lib/reactions/service";

// The Love and Follow buttons. WHO is asking comes from their login, never from anything the browser sends.
// Failures come back as { ok: false, message } because production hides thrown server-action errors.

export async function reactToCoach(input: { coachId: string; kind: ReactionKind; on: boolean }): Promise<ReactionResult> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { ok: false, message: "Please sign in again." };

    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    if (profile?.role !== "student") return { ok: false, message: "Only students can love or follow a coach." };
    if (!(await isAgeCleared(user.id, profile.role))) return { ok: false, message: AGE_GATE_MESSAGE };

    const result = await setCoachReaction(createAdminClient(), user.id, {
      coachId: input?.coachId,
      kind: input?.kind,
      on: input?.on,
    });
    // So going away and pressing Back never shows the old total.
    if (result.ok) revalidatePath("/student/teachers/[teacherId]", "page");
    return result;
  } catch (err) {
    console.error("[reactions] failed:", err);
    return { ok: false, message: REACTION_UNAVAILABLE };
  }
}
