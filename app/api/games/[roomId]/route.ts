import { badRequest, forMe, ownBody } from "@/lib/games/http";
import { askRoom } from "@/lib/games/requests";
import { viewRoom } from "@/lib/games/service";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ roomId: string }> };

/** What the signed-in player's screen should show now. */
export async function GET(request: Request, { params }: Props) {
  const { roomId } = await params;
  const query = new URL(request.url).searchParams;
  return forMe(async (admin, me) => {
    const view = await viewRoom(admin, me, roomId, query.get("session"), Number(query.get("after")) || 0);
    return view ? { ok: true, view } : { ok: false, refused: true, message: "You are not in this room." };
  });
}

/** A move, a roll, a call and everything else that happens inside a room (lib/games/requests.ts). */
export async function POST(request: Request, { params }: Props) {
  const { roomId } = await params;
  const body = await ownBody(request);
  return body ? forMe((admin, me) => askRoom(admin, me, roomId, body)) : badRequest();
}
