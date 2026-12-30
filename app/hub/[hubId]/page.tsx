import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HubAbout } from "@/components/hubs/HubAbout";
import { NextStep, PublicShell } from "@/components/public/PublicShell";
import { Card } from "@/components/ui/Card";
import { loadHub, NOT_AVAILABLE, shareMetadata, viewerOrStudentPage } from "@/lib/share/page";
import { hubPath, previewText } from "@/lib/share/rules";

// A hub or community's shared page: no login needed. What it may show is decided by hub_public in the database:
// never times, places, files, the discussion or anything about members.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ hubId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const hub = await loadHub((await params).hubId);
  if (!hub) return NOT_AVAILABLE;
  return shareMetadata(`${hub.title} · by ${hub.organiser.name}`, previewText(hub.summary), hubPath(hub.id));
}

export default async function PublicHubPage({ params }: Props) {
  const hub = await loadHub((await params).hubId);
  if (!hub) notFound();
  const path = hubPath(hub.id);
  const viewer = await viewerOrStudentPage(hub.organiser.id, `/student/hubs/${hub.id}`);
  return (
    <PublicShell path={path} viewer={viewer}>
      <HubAbout hub={hub} />
      <Card className="flex flex-col gap-3">
        <NextStep path={path} viewer={viewer} actions={[{ label: hub.kind === "shop" ? "Buy it" : `Join this ${hub.kind}`, primary: true }]} />
        {hub.kind === "shop" ? (
          <p className="text-xs text-ink-faint">Only adults can buy. {hub.physical ? "Your details go only to the seller, after you have paid." : "The files open in your account after you have paid."}</p>
        ) : (
        <p className="text-xs text-ink-faint">
          {viewer === "visitor" ? "Log in to see times and the area." : "Times and the area are not shown on this public page."} The exact place, files and group discussion open once
          you&apos;ve joined. Under-18s need their parent or guardian&apos;s yes.
        </p>
        )}
      </Card>
    </PublicShell>
  );
}
