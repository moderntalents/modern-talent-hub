"use server";

// The Games Centre's few form-like actions: asking a guardian about calls, and what administrators can do. Who is asking
// comes from the login; the database decides whether they may. Playing goes through app/api/games instead.

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/messages/rules";
import { askGuardianAboutCalls } from "@/lib/games/consent";
import { attempt, call, type Admin, type Result } from "@/lib/games/service";

const no = (message: string) => ({ ok: false, message }) as const;

async function asMe<T extends object>(ids: unknown[], run: (admin: Admin, me: string) => Promise<Result<T>>): Promise<Result<T>> {
  if (!ids.every(isUuid)) return no("This page isn't available.");
  try {
    const { data: { user } } = await (await createClient()).auth.getUser();
    if (!user) return no("Please sign in again.");
    const result = await run(createAdminClient(), user.id);
    if (result.ok) revalidatePath("/admin/games");
    return result;
  } catch (err) {
    console.error("[games] action failed:", err instanceof Error ? err.message : err);
    return no("Something went wrong. Please try again.");
  }
}
const change = (ids: unknown[], fn: string, args: Record<string, unknown>) =>
  asMe(ids, (admin, me) => attempt(fn, async () => (await call(admin, fn, { p_actor: me, ...args }), {})));

export const askMyGuardian = async (): Promise<Result<{ sentTo: string }>> => asMe([], (admin, me) => askGuardianAboutCalls(admin, me));

// ---- Administrators (the database checks that they are one)

export const resolveGameReport = async (report: string, outcome: "no_action" | "calls_stopped" | "games_stopped"): Promise<Result> =>
  change([report], "game_admin_resolve", { p_report: report, p_outcome: outcome });
export const restrictPlayer = async (player: string, what: "games" | "calls", on: boolean): Promise<Result> =>
  change([player], "game_admin_restrict", { p_user: player, p_what: what, p_on: on === true });
export const closeGameRoom = async (room: string): Promise<Result> => change([room], "game_admin_close", { p_room: room });
export const saveGameSettings = async (games: boolean, calls: boolean, minorsCalls: boolean): Promise<Result> =>
  change([], "game_admin_settings", { p_games: games === true, p_calls: calls === true, p_minors_calls: minorsCalls === true });
