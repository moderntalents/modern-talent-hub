import { badRequest, forMe, ownBody } from "@/lib/games/http";
import { askGames } from "@/lib/games/requests";

export const dynamic = "force-dynamic";

/** Opening a room, using an invitation, answering a challenge (lib/games/requests.ts). */
export async function POST(request: Request) {
  const body = await ownBody(request);
  return body ? forMe((admin, me) => askGames(admin, me, body)) : badRequest();
}
