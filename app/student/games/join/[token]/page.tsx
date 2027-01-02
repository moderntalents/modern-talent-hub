import type { Metadata } from "next";
import { JoinRoom } from "@/components/games/JoinRoom";
import { requireRole } from "@/lib/auth";

export const metadata: Metadata = { title: "Joining a game — Modern Talent Hub", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  await requireRole("student");
  return <JoinRoom token={(await params).token} />;
}
