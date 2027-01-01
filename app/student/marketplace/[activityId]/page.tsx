import { notFound } from "next/navigation";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth";
import { getSignedUrl } from "@/lib/storage";
import { arePaymentsEnabled } from "@/lib/settings";
import { isCurrent, joinOption } from "@/lib/enrolment";
import { isVideoFile } from "@/lib/uploads";
import { videoTitle } from "@/lib/video";
import { getVideoStreams, prepareVideoStreams } from "@/lib/video-streams";
import { VideoPlayer } from "@/components/video/VideoPlayer";
import { StudentLiveCard } from "@/components/live/StudentLiveCard";
import { effectiveLiveStatus, formatSchedule } from "@/lib/live/status";
import { BILLING_LABELS, formatKes } from "@/lib/constants";
import { activityLabel } from "@/lib/directory/rules";
import { Card, Badge } from "@/components/ui/Card";
import { StartConversationButton } from "@/components/messages/StartConversationButton";
import { MessagingLockedNote } from "@/components/messages/MessagingLockedNote";
import { getAccountStatus } from "@/lib/messaging-gate";
import { SubscribeForm } from "./SubscribeForm";

export default async function ActivityDetailPage({
  params,
}: {
  params: Promise<{ activityId: string }>;
}) {
  const { activityId } = await params;
  const session = await getSessionProfile();
  const supabase = await createClient();
  const messagingState = (await getAccountStatus(supabase, session!.user.id)).messaging;
  const canMessage = messagingState.kind === "allowed";

  const [{ data: activity }, { data: materials }, { data: subscription }] = await Promise.all([
    supabase.from("activities").select("*, profiles(full_name)").eq("id", activityId).single(),
    supabase.from("activity_materials").select("*").eq("activity_id", activityId),
    supabase
      .from("subscriptions")
      .select("id, status, current_period_end")
      .eq("activity_id", activityId)
      .eq("student_id", session!.user.id)
      .maybeSingle(),
  ]);

  if (!activity) notFound();

  // The same rule as the payment code: once the time paid for has ended, the student may pay again.
  const current = isCurrent(subscription);
  const ended = subscription?.status === "active" && !current;
  const join = joinOption(activity.price, await arePaymentsEnabled());

  // A payment that isn't settled yet, so leaving or reloading the page doesn't lose track of it.
  const { data: openPayment } =
    subscription && !current
      ? await supabase
          .from("payment_transactions")
          .select("id, status")
          .eq("subscription_id", subscription.id)
          .in("status", ["pending", "review"])
          .limit(1)
          .maybeSingle()
      : { data: null };

  const materialLinks = await Promise.all(
    (materials ?? []).map(async (m) => ({ ...m, url: await getSignedUrl("activity-materials", m.storage_path) })),
  );

  // Live class attached to this activity, if the teacher scheduled one. A
  // tolerant query: if it fails the activity simply shows as a regular activity.
  const { data: live } = await supabase.from("live_sessions").select("*").eq("activity_id", activityId).maybeSingle();
  const enrolled = subscription?.status === "active";

  // Only files this student could open just now (enrolled, and a signed link was given) get the version with
  // several qualities.
  const videos = enrolled ? materialLinks.filter((m) => m.url && isVideoFile(m.file_type, m.file_name)) : [];
  const videoPaths = videos.map((m) => m.storage_path);
  const streams = await getVideoStreams("activity-materials", videoPaths);
  if (videoPaths.length > 0) after(() => prepareVideoStreams("activity-materials", videoPaths));

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Badge tone="info">{activityLabel(activity.category, activity.activity_type)}</Badge>
        <h1 className="mt-2 font-head text-xl font-extrabold">{activity.title}</h1>
        <p className="text-sm text-ink-soft">
          by {(activity as unknown as { profiles: { full_name: string } | null }).profiles?.full_name ?? "Teacher"}
          {activity.location ? ` · ${activity.location}` : ""}
        </p>
      </div>

      {activity.description && <p className="whitespace-pre-line text-sm text-ink-soft">{activity.description}</p>}

      <div className="flex flex-wrap gap-2 text-xs text-ink-faint">
        {activity.level && <Badge tone="info">Level: {activity.level}</Badge>}
        {activity.age_range && <Badge tone="info">Ages {activity.age_range}</Badge>}
      </div>

      {/* The Enroll button on a card (components/activities/EnrollButton.tsx) leads here. */}
      <Card>
        <p id="enrol" className="scroll-mt-24 font-head text-lg font-extrabold">
          {activity.price > 0 ? formatKes(activity.price) : "Free"}
          {activity.price > 0 && (
            <span className="text-sm font-normal text-ink-faint">{BILLING_LABELS[activity.billing]}</span>
          )}
        </p>
        <div className="mt-3">
          {ended && (
            <p className="mb-3 text-sm font-semibold text-[var(--warning-text)]">
              {join === "free" ? "Your time in this activity has ended. Enrol again below." : "The time you paid for has ended. Pay again to continue."}
            </p>
          )}
          <SubscribeForm
            activityId={activity.id}
            join={join}
            alreadySubscribed={current}
            openPayment={openPayment}
          />
        </div>
      </Card>

      {enrolled && (
        <Card className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold">Questions or homework?</p>
            <p className="text-xs text-ink-faint">Message your coach and attach your work as a PDF.</p>
          </div>
          {canMessage ? (
            <StartConversationButton
              target={{ kind: "activity", activityId: activity.id }}
              label="Message coach"
              basePath="/student/messages"
              variant="outline"
            />
          ) : (
            <MessagingLockedNote state={messagingState} />
          )}
        </Card>
      )}

      {live && (
        <StudentLiveCard
          sessionId={live.id}
          status={effectiveLiveStatus(live)}
          scheduledLabel={formatSchedule(live.scheduled_at)}
          durationMinutes={live.duration_minutes}
          noun="activity"
          joinBlockedReason={enrolled ? undefined : "Enrol in this activity above to join its live class."}
        />
      )}

      {materialLinks.length > 0 && (
        <div>
          <h2 className="mb-2 font-head text-sm font-bold uppercase tracking-wide text-ink-faint">
            Materials
          </h2>
          <div className="flex flex-col gap-2">
            {materialLinks.map((m) =>
              // Enrolled students can watch an uploaded video right here;
              // everyone else (and every other file type) gets the usual row.
              m.url && videos.includes(m) ? (
                <VideoPlayer
                  key={m.id}
                  src={m.url}
                  stream={streams.get(m.storage_path)}
                  title={videoTitle(m.file_name, activity.title, videos.indexOf(m), videos.length)}
                />
              ) : (
                <Card key={m.id} className="flex items-center justify-between">
                  <p className="text-sm font-semibold">{m.file_name}</p>
                  {m.url && subscription?.status === "active" ? (
                    <a href={m.url} download className="text-sm font-semibold text-brand-cyan-deep">
                      Download
                    </a>
                  ) : (
                    <span className="text-xs text-ink-faint">Enrol to access</span>
                  )}
                </Card>
              ),
            )}
          </div>
        </div>
      )}
    </div>
  );
}
