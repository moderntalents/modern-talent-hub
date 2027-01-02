import "server-only";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { friendlyGameError } from "@/lib/games/rules";
import type { Body } from "@/lib/games/requests";
import type { Admin } from "@/lib/games/service";

export const gameJson = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Who is asking, from their login and nothing else. */
async function whoAsks(): Promise<string | null> {
  const { data: { user } } = await (await createClient()).auth.getUser();
  return user?.id ?? null;
}

/** Runs a request for the signed-in person. */
export async function forMe(run: (admin: Admin, me: string) => Promise<object>): Promise<NextResponse> {
  try {
    const me = await whoAsks();
    if (!me) return gameJson({ ok: false, message: "Please sign in again.", signedOut: true }, 401);
    return gameJson(await run(createAdminClient(), me));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!message.includes("games:")) console.error("[games] request failed:", message);
    return gameJson({ ok: false, message: friendlyGameError(message), refused: message.includes("games:") }, message.includes("games:") ? 403 : 500);
  }
}

/** The body of a request sent by our own pages. Another website can't send one: browsers say where a request comes from. */
export async function ownBody(request: Request): Promise<Body | null> {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    if (!origin || new URL(origin).host !== host) return null;
    const text = await request.text();
    const body: unknown = text.length <= 60_000 ? JSON.parse(text) : null;
    return body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Body) : null;
  } catch {
    return null;
  }
}
export const badRequest = () => gameJson({ ok: false, message: "That can't be done." }, 400);
