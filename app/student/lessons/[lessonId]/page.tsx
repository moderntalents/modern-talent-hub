import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth";
import { getSignedUrl } from "@/lib/storage";
import { isCurrent } from "@/lib/enrolment";
import { priceLabel } from "@/lib/constants";
import { humanFileSize } from "@/lib/format";
import { getVideoSource, videoTitle } from "@/lib/video";
import { getVideoStreams, prepareVideoStreams } from "@/lib/video-streams";
import { VideoPlayer } from "@/components/video/VideoPlayer";
import { StudentLiveCard } from "@/components/live/StudentLiveCard";
import { effectiveLiveStatus, formatSchedule } from "@/lib/live/status";
import { isVideoFile } from "@/lib/uploads";
import { Card } from "@/components/ui/Card";
import { AssignmentSubmitForm } from "./AssignmentSubmitForm";
import { LockedLesson } from "./LockedLesson";

export default async function LessonPage({ params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  const session = await getSessionProfile();
  const supabase = await createClient();

  const [{ data: lesson }, { data: materials }, { data: assignment }, { data: enrolment }] = await Promise.all([
    supabase.from("lessons").select("*, subjects(name)").eq("id", lessonId).single(),
    supabase.from("lesson_materials").select("*").eq("lesson_id", lessonId),
    supabase.from("assignments").select("*").eq("lesson_id", lessonId).maybeSingle(),
    supabase
      .from("subscriptions")
      .select("id, status, current_period_end")
      .eq("lesson_id", lessonId)
      .eq("student_id", session!.user.id)
      .maybeSingle(),
  ]);

  // The database gives a priced lesson only to students who have paid for it (0036). Anyone else sees its price.
  if (!lesson) return <LockedLesson lessonId={lessonId} enrolment={enrolment} />;

  let submission = null;
  if (assignment) {
    const { data } = await supabase
      .from("assignment_submissions")
      .select("*")
      .eq("assignment_id", assignment.id)
      .eq("student_id", session!.user.id)
      .maybeSingle();
    submission = data;
  }

  const materialLinks = await Promise.all(
    (materials ?? []).map(async (m) => ({
      ...m,
      url: await getSignedUrl("lesson-materials", m.storage_path),
    })),
  );

  // A pasted YouTube/Vimeo link becomes an embedded player; a direct file link
  // plays in a <video>. Uploaded video files play inline; everything else is a
  // download.
  const lessonVideo = getVideoSource(lesson.video_url);

  // Live class attached to this lesson, if the teacher scheduled one. A
  // tolerant query: if it fails the lesson simply shows as a normal lesson.
  const { data: live } = await supabase.from("live_sessions").select("*").eq("lesson_id", lessonId).maybeSingle();
  const videoMaterials = materialLinks.filter((m) => isVideoFile(m.file_type, m.file_name));
  // Only files this student could open just now (a signed link was given) get the version with several qualities.
  const videoPaths = videoMaterials.filter((m) => m.url).map((m) => m.storage_path);
  const streams = await getVideoStreams("lesson-materials", videoPaths);
  if (videoPaths.length > 0) after(() => prepareVideoStreams("lesson-materials", videoPaths));
  const otherMaterials = materialLinks.filter((m) => !isVideoFile(m.file_type, m.file_name));

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">
          {(lesson as unknown as { subjects: { name: string } | null }).subjects?.name}
        </p>
        <h1 className="font-head text-xl font-extrabold">{lesson.title}</h1>
        {lesson.description && <p className="mt-1 text-sm text-ink-soft">{lesson.description}</p>}
        {lesson.price > 0 && isCurrent(enrolment) && (
          <p className="mt-1 text-xs font-semibold text-[var(--success-text)]">
            ✓ Paid · {priceLabel(lesson.price, lesson.billing)}
            {enrolment?.current_period_end
              ? ` · open until ${new Date(enrolment.current_period_end).toLocaleDateString("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" })}`
              : ""}
          </p>
        )}
      </div>

      {live && (
        <StudentLiveCard
          sessionId={live.id}
          status={effectiveLiveStatus(live)}
          scheduledLabel={formatSchedule(live.scheduled_at)}
          durationMinutes={live.duration_minutes}
          noun="lesson"
        />
      )}

      {lessonVideo?.kind === "embed" && (
        <div className="overflow-hidden rounded-[var(--radius-brand)] border border-line bg-black">
          <iframe
            src={lessonVideo.src}
            title={lesson.title}
            className="aspect-video w-full"
            allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        </div>
      )}
      {lessonVideo?.kind === "file" && <VideoPlayer src={lessonVideo.src} title={lesson.title} />}

      {videoMaterials.map(
        (m, i) =>
          m.url && (
            <VideoPlayer
              key={m.id}
              src={m.url}
              stream={streams.get(m.storage_path)}
              title={videoTitle(m.file_name, lesson.title, i, videoMaterials.length)}
            />
          ),
      )}

      {otherMaterials.length > 0 && (
        <div>
          <h2 className="mb-2 font-head text-sm font-bold uppercase tracking-wide text-ink-faint">
            Materials
          </h2>
          <div className="flex flex-col gap-2">
            {otherMaterials.map((m) => (
              <Card key={m.id} className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold">{m.file_name}</p>
                  <p className="text-xs text-ink-faint">{humanFileSize(m.file_size)}</p>
                </div>
                {m.url ? (
                  <a href={m.url} download className="text-sm font-semibold text-brand-cyan-deep">
                    Download
                  </a>
                ) : (
                  <span className="text-xs text-ink-faint">Unavailable</span>
                )}
              </Card>
            ))}
          </div>
        </div>
      )}

      {assignment && (
        <div>
          <h2 className="mb-2 font-head text-sm font-bold uppercase tracking-wide text-ink-faint">
            Assignment: {assignment.title}
          </h2>
          {assignment.instructions && (
            <p className="mb-2 text-sm text-ink-soft">{assignment.instructions}</p>
          )}
          <AssignmentSubmitForm
            assignmentId={assignment.id}
            lessonId={lesson.id}
            studentId={session!.user.id}
            existingFileName={submission?.file_name ?? null}
            grade={submission?.grade ?? null}
            feedback={submission?.feedback ?? null}
          />
        </div>
      )}
    </div>
  );
}
