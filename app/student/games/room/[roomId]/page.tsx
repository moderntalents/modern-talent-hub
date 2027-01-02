import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GameRoom } from "@/components/games/GameRoom";
import { Card } from "@/components/ui/Card";
import { requireRole } from "@/lib/auth";
import { friendlyGameError } from "@/lib/games/rules";
import { viewRoom } from "@/lib/games/service";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Game room — Modern Talent Hub", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function RoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { user } = await requireRole("student");
  const { roomId } = await params;
  let view;
  try {
    view = await viewRoom(createAdminClient(), user.id, roomId);
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (!message.includes("games:")) throw err;
    return <Card><p role="status" className="text-sm">{friendlyGameError(message)}</p></Card>;
  }
  if (!view) notFound();
  return <GameRoom key={view.id} first={view} />;
}
