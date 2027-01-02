import type { Metadata } from "next";
import { NextStep, NotAvailable, PublicShell } from "@/components/public/PublicShell";
import { Card } from "@/components/ui/Card";
import { GAMES } from "@/lib/games/rules";
import { peekInvite } from "@/lib/games/service";
import { gamePath } from "@/lib/share/rules";
import { viewerOrStudentPage } from "@/lib/share/page";
import { createAdminClient } from "@/lib/supabase/admin";

// Where a private invitation link leads. Students who are signed in go straight on to the room; everyone else is asked to
// sign in first and then comes back here. It never says who sent the link, or who is in the room.
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "You're invited to a game — Modern Talent Hub",
  description: "Sign in with your student account to join the private room.",
  robots: { index: false, follow: false },
};

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await peekInvite(createAdminClient(), token).catch(() => null);
  if (!invite) return <NotAvailable what="page" />;
  const path = gamePath(token.toLowerCase());
  const viewer = await viewerOrStudentPage("", `/student/games/join/${token.toLowerCase()}`);
  const game = GAMES[invite.game];
  return (
    <PublicShell path={path} viewer={viewer}>
      <Card className="flex flex-col items-center gap-3 py-8 text-center">
        <span aria-hidden="true" className="text-5xl">{game.icon}</span>
        <h1 className="font-head text-2xl font-extrabold">{invite.open ? `You're invited to play ${game.name}` : "This invitation has ended"}</h1>
        <p className="max-w-md text-sm text-ink-soft">{invite.open ? "Someone sent you a private link to their game room on Modern Talent Hub. Playing is completely free." : "The game has started, or the link is more than 24 hours old. Ask your friend for a new one."}</p>
        {invite.open && (viewer === "staff"
          ? <p className="text-sm text-ink-soft">Games are for student accounts.</p>
          : <NextStep path={path} viewer={viewer} centered actions={[{ label: "Sign in and play", primary: true }]} />)}
      </Card>
    </PublicShell>
  );
}
