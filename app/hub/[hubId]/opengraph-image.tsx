import { notFound } from "next/navigation";
import { CARD_SIZE, shareCard } from "@/lib/share/card";
import { loadHub } from "@/lib/share/page";

export const alt = "Hubs & Communities on Modern Talent Hub";
export const size = CARD_SIZE;
export const contentType = "image/png";
export const dynamic = "force-dynamic";

export default async function Image({ params }: { params: Promise<{ hubId: string }> }) {
  const hub = await loadHub((await params).hubId);
  if (!hub) notFound();
  return shareCard({ eyebrow: hub.category, title: hub.title, line: `with ${hub.organiser.name}`, person: { ...hub.organiser, avatarSrc: hub.organiser.avatar_url } });
}
