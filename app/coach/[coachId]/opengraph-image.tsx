import { notFound } from "next/navigation";
import { subtitleOf } from "@/lib/directory/rules";
import { CARD_SIZE, shareCard } from "@/lib/share/card";
import { loadCoach } from "@/lib/share/page";

export const alt = "Coach profile on Modern Talent Hub";
export const size = CARD_SIZE;
export const contentType = "image/png";
export const dynamic = "force-dynamic";

export default async function Image({ params }: { params: Promise<{ coachId: string }> }) {
  const coach = await loadCoach((await params).coachId);
  if (!coach) notFound();
  const titles = [...coach.activities, ...coach.lessons].map((a) => a.title).join(", ");
  return shareCard({ eyebrow: subtitleOf(coach), title: coach.name, line: titles || "See the full profile", person: coach });
}
