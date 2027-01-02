import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GamesTop } from "@/components/games/GamesTop";
import { ChessReplay } from "@/components/games/MatchReplay";
import { Card } from "@/components/ui/Card";
import { requireRole } from "@/lib/auth";
import { GAMES, REASON_WORDS, outcomeWords } from "@/lib/games/rules";
import { viewMatch } from "@/lib/games/service";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "A finished game — Modern Talent Hub" };
export const dynamic = "force-dynamic";

export default async function MatchPage({ params }: { params: Promise<{ matchId: string }> }) {
  const { user } = await requireRole("student");
  const match = await viewMatch(createAdminClient(), user.id, (await params).matchId);
  if (!match) notFound();
  const me = match.players.find((p) => p.seat === match.me);
  const when = new Date(match.ended_at).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" });
  const rolls = match.moves.filter((m) => m.includes("r")).length;
  const captures = match.moves.filter((m) => m.includes("x")).length;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <GamesTop title={`${GAMES[match.game].icon} ${GAMES[match.game].name}, ${when}`} text={me && `${outcomeWords(match.game, me.outcome, me.place, match.players.length, match.reason)} (${REASON_WORDS[match.reason]})`} />
      <Card>
        <ol className="flex flex-col gap-1 text-sm">
          {match.players.map((p) => <li key={p.seat}><strong>{p.outcome === "draw" ? "–" : `${p.place}.`}</strong> {p.name}{p.seat === match.me && " (you)"}</li>)}
        </ol>
        {match.game === "ludo" && <p className="mt-2 text-sm text-ink-soft">{rolls} rolls of the dice and {captures} {captures === 1 ? "capture" : "captures"}.</p>}
      </Card>
      {match.game === "chess" && (match.moves.length > 0 ? <ChessReplay moves={match.moves} asBlack={false} /> : <p className="text-sm text-ink-faint">No moves were made.</p>)}
    </div>
  );
}
