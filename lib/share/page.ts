import "server-only";
import { cache } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAgeState } from "@/lib/account-setup";
import { getSessionProfile } from "@/lib/auth";
import { getCoachTotals } from "@/lib/reactions/service";
import { getPublicActivity, getPublicCoach, getPublicLesson } from "@/lib/share/service";
import { getPublicHub } from "@/lib/hubs/service";
import { getSiteUrl } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Once per request, though the page and its preview details both ask.
export const loadCoach = cache((id: string) => getPublicCoach(createAdminClient(), id, process.env.NEXT_PUBLIC_SUPABASE_URL));
export const loadActivity = cache((id: string) => getPublicActivity(createAdminClient(), id, process.env.NEXT_PUBLIC_SUPABASE_URL));
export const loadLesson = cache((id: string) => getPublicLesson(createAdminClient(), id, process.env.NEXT_PUBLIC_SUPABASE_URL));
export const loadHub = cache((id: string) => getPublicHub(createAdminClient(), id));

/** Who is looking at a shared page, which decides only what the page invites them to do next. */
export type Viewer = "visitor" | "staff" | "owner" | "needs_age" | "waiting";

/** Students who can use the app go straight to the usual page, where Love, Follow, enrolling and paying already work. */
export async function viewerOrStudentPage(coachId: string, studentPage: string): Promise<Viewer> {
  const session = await getSessionProfile();
  if (!session) return "visitor";
  if (session.user.id === coachId) return "owner";
  if (session.profile.role !== "student") return "staff";
  const state = await getAgeState(await createClient(), session.user.id);
  if (state.kind === "ok") redirect(studentPage);
  return state.kind === "needs_age" ? "needs_age" : "waiting";
}

/** A coach's likes and followers, for signed-in coaches. Visitors see the buttons without numbers. */
export async function totalsFor(viewer: Viewer, coachId: string) {
  return viewer === "owner" || viewer === "staff" ? getCoachTotals(createAdminClient(), coachId) : null;
}

/** Title, description and address for WhatsApp, Facebook and others. The picture is opengraph-image.tsx beside each page. */
export function shareMetadata(title: string, description: string, path: string): Metadata {
  return {
    metadataBase: new URL(getSiteUrl()),
    title: `${title} — Modern Talent Hub`,
    description,
    alternates: { canonical: path },
    robots: { index: false, follow: false }, // for people who were sent the link, not for search engines
    openGraph: { type: "website", siteName: "Modern Talent Hub", locale: "en_KE", url: path, title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

export const NOT_AVAILABLE: Metadata = {
  title: "Not available — Modern Talent Hub",
  robots: { index: false, follow: false },
};
