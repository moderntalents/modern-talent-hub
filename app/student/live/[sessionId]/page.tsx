import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionProfile } from "@/lib/auth";
import { hubLiveClass, hubTitles } from "@/lib/hubs/service";
import { effectiveLiveStatus } from "@/lib/live/status";
import { LiveRoom } from "@/components/live/LiveRoom";
import { LiveBadge } from "@/components/live/LiveBadge";
import { AutoRefresh } from "@/components/live/AutoRefresh";
import { EmptyState } from "@/components/ui/EmptyState";

// The student's view of a live class. Row-level security only returns sessions
// whose lesson/activity is published; whether THIS student may enter (e.g. is
// enrolled in a live activity) is checked again on the server when they join.
export default async function StudentLiveRoomPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const supabase = await createClient();

  const { data: own } = await supabase
    .from("live_sessions")
    .select("*, lessons(title), activities(title)")
    .eq("id", sessionId)
    .maybeSingle();
  // A hub's class isn't readable with the student's own login: the server checks that they are in the hub.
  const live = own ?? (await hubLiveClass(createAdminClient(), (await getSessionProfile())!.user.id, sessionId));
  if (!live) notFound();
  const hub = live.hub_id ? (await hubTitles(createAdminClient(), [live.hub_id])).get(live.hub_id) : undefined;

  const parents = live as unknown as { lessons: { title: string } | null; activities: { title: string } | null };
  const title = parents.lessons?.title ?? parents.activities?.title ?? hub?.title ?? "Live class";
  const noun = live.kind === "lesson" ? "lesson" : live.kind === "hub" ? "session" : "activity";
  const backHref = live.kind === "hub" ? `/student/hubs/${live.hub_id}` : live.kind === "lesson" ? `/student/lessons/${live.lesson_id}` : `/student/marketplace/${live.activity_id}`;
  const status = effectiveLiveStatus(live);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link href={backHref} className="text-sm font-semibold text-brand-cyan-deep">
          ← Back to {noun}
        </Link>
        <div className="mt-1 flex items-center justify-between gap-3">
          <h1 className="font-head text-xl font-extrabold">{title}</h1>
          <LiveBadge status={status} />
        </div>
      </div>

      {status === "live" ? (
        <LiveRoom sessionId={live.id} />
      ) : (
        <>
          <AutoRefresh seconds={15} enabled={status === "upcoming"} />
          <EmptyState
            title={status === "ended" ? `This live ${noun} has ended` : `This live ${noun} hasn't started yet`}
            description={status === "ended" ? undefined : "Stay on this page — it will open by itself when the teacher starts."}
          />
        </>
      )}
    </div>
  );
}
