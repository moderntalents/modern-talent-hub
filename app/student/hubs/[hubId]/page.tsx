import { after } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HubAbout } from "@/components/hubs/HubAbout";
import { DiscussionBoard, MaterialList, SessionList } from "@/components/hubs/HubInside";
import { BuyPanel } from "@/components/hubs/BuyPanel";
import { JoinPanel } from "@/components/hubs/JoinPanel";
import { ReportForm } from "@/components/hubs/ReportForm";
import { EmptyState } from "@/components/ui/EmptyState";
import { getSessionProfile } from "@/lib/auth";
import { MessagingLockedNote } from "@/components/messages/MessagingLockedNote";
import { StartConversationButton } from "@/components/messages/StartConversationButton";
import { HUB_BUCKET, KIND_NOUN, agesLabel } from "@/lib/hubs/rules";
import { getMessagingState } from "@/lib/messaging-gate";
import { prepareVideoStreams } from "@/lib/video-streams";
import { hubVideos, viewHub } from "@/lib/hubs/service";
import { arePaymentsEnabled } from "@/lib/settings";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function HubPage({ params }: { params: Promise<{ hubId: string }> }) {
  const { hubId } = await params;
  const { user } = (await getSessionProfile())!;
  const [hub, paymentsOn] = await Promise.all([viewHub(createAdminClient(), user.id, hubId), arePaymentsEnabled()]);
  if (!hub) notFound();
  const back = (
    <Link href="/student/hubs" className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-brand-cyan-deep">
      ← Hubs &amp; Communities
    </Link>
  );
  if (hub.not_for_your_age) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <EmptyState title="This isn't open to your age group" description={`“${hub.title}” is for: ${agesLabel(hub)}.`} />
      </div>
    );
  }

  const shop = hub.kind === "shop";
  const materials = hub.materials ?? [];
  const videos = hubVideos(materials);
  if (videos.length > 0) after(() => prepareVideoStreams(HUB_BUCKET, videos));
  const messaging = hub.access && !hub.organiser.by_mth ? await getMessagingState(user.id) : null;

  const inside = hub.access && (shop ? materials.length > 0 && (
    <section className="flex flex-col gap-3">
      <h2 className="font-head text-lg font-extrabold">Your files</h2>
      <MaterialList materials={materials} name={hub.title} />
    </section>
  ) : (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="font-head text-lg font-extrabold">Sessions</h2>
        <SessionList sessions={hub.sessions ?? []} />
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="font-head text-lg font-extrabold">Files and links</h2>
        <MaterialList materials={materials} name={hub.title} />
      </section>
      {hub.discussion !== "off" && (
        <section className="flex flex-col gap-3">
          <h2 className="font-head text-lg font-extrabold">Group discussion</h2>
          <DiscussionBoard hubId={hub.id} posts={hub.posts ?? []} discussion={hub.discussion} withUnder18s={hub.min_age < 18} />
        </section>
      )}
    </>
  ));

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {back}
      <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0"><HubAbout hub={hub} /></div>
        <div className="flex min-w-0 flex-col gap-3">
          {shop ? <BuyPanel hub={hub} paymentsOn={paymentsOn} /> : <JoinPanel hub={hub} paymentsOn={paymentsOn} />}
          {messaging &&
            (messaging.kind === "allowed" ? (
              <StartConversationButton target={{ kind: "teacher", teacherId: hub.organiser.id }} label={shop ? "Message seller" : "Message organiser"} basePath="/student/messages" variant="outline" fullWidth />
            ) : (
              <MessagingLockedNote state={messaging} fullWidth />
            ))}
          <ReportForm hubId={hub.id} label={`Report this ${KIND_NOUN[hub.kind]}`} shop={shop} />
        </div>
        {inside && <div className="flex min-w-0 flex-col gap-6 lg:col-start-1">{inside}</div>}
      </div>
    </div>
  );
}
