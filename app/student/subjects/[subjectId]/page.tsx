import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Card, Badge } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { LiveBadge } from "@/components/live/LiveBadge";
import { getLiveSummaries } from "@/lib/live/queries";
import { effectiveLiveStatus, formatSchedule } from "@/lib/live/status";
import { levelName } from "@/lib/education";
import { priceLabel } from "@/lib/constants";
import { getPublishedLessons } from "@/lib/lessons";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function SubjectDetailPage({
  params,
}: {
  params: Promise<{ subjectId: string }>;
}) {
  const { subjectId } = await params;
  const supabase = await createClient();

  const [{ data: subject }, lessons] = await Promise.all([
    supabase.from("subjects").select("*").eq("id", subjectId).single(),
    getPublishedLessons({ subjectId }),
  ]);

  if (!subject) notFound();

  // Live lessons carry an UPCOMING / LIVE / ENDED badge; recorded lessons look as before.
  const liveByLesson = await getLiveSummaries("lesson", lessons.map((l) => l.id), createAdminClient());

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="font-head text-xl font-extrabold">{subject.name}</h1>
        <p className="text-sm text-ink-soft">
          {levelName(subject.level) ? `${levelName(subject.level)} · ` : ""}
          {lessons.length} lessons available
        </p>
      </div>

      {lessons.length > 0 ? (
        <div className="flex flex-col gap-2">
          {lessons.map((lesson) => {
            const live = liveByLesson.get(lesson.id);
            return (
              <Link key={lesson.id} href={`/student/lessons/${lesson.id}`}>
                <Card className="flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold">{lesson.title}</p>
                    {live ? (
                      <p className="text-xs text-ink-faint">
                        Live class · {formatSchedule(live.scheduled_at)}
                      </p>
                    ) : (
                      lesson.description && (
                        <p className="line-clamp-1 text-xs text-ink-faint">{lesson.description}</p>
                      )
                    )}
                    <p className="text-xs font-semibold text-ink-soft">{priceLabel(lesson.price, lesson.billing)}</p>
                  </div>
                  {live ? (
                    <LiveBadge status={effectiveLiveStatus(live)} />
                  ) : (
                    lesson.hasVideo && <Badge tone="info">Video</Badge>
                  )}
                </Card>
              </Link>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title="No lessons published yet"
          description="Check back soon — teachers add new lessons regularly."
        />
      )}
    </div>
  );
}
