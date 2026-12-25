import { notFound } from "next/navigation";
import { CARD_SIZE, shareCard } from "@/lib/share/card";
import { loadActivity } from "@/lib/share/page";

export const alt = "Activity on Modern Talent Hub";
export const size = CARD_SIZE;
export const contentType = "image/png";
export const dynamic = "force-dynamic";

export default async function Image({ params }: { params: Promise<{ activityId: string }> }) {
  const activity = await loadActivity((await params).activityId);
  if (!activity) notFound();
  return shareCard({ eyebrow: activity.label, title: activity.title, line: `with ${activity.coach.name}`, person: activity.coach });
}
