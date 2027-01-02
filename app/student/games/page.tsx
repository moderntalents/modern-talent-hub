import type { Metadata } from "next";
import { GamesHome } from "@/components/games/GamesHome";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Card";
import { requireRole } from "@/lib/auth";
import { avoidedPlayers, gamesHome } from "@/lib/games/service";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Games — Modern Talent Hub" };
export const dynamic = "force-dynamic";

export default async function GamesPage() {
  const { user } = await requireRole("student"); // this page reads with the server's own access, so it checks for itself
  const admin = createAdminClient();
  const home = await gamesHome(admin, user.id);
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div>
        <h1 className="flex flex-wrap items-center gap-2 font-head text-xl font-extrabold">Games <Badge tone="success">Always free</Badge></h1>
        <p className="text-sm text-ink-soft">Play Chess and Ludo with friends, in private rooms.</p>
      </div>
      {home.refusal !== null ? <Card><p role="status" className="text-sm">{home.refusal}</p></Card> : <GamesHome home={home} blocked={await avoidedPlayers(admin, user.id)} />}
    </div>
  );
}
