import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NextStep, PublicShell } from "@/components/public/PublicShell";
import { Avatar } from "@/components/ui/Avatar";
import { Badge, Card } from "@/components/ui/Card";
import { priceLabel } from "@/lib/constants";
import { loadLesson, NOT_AVAILABLE, shareMetadata, viewerOrStudentPage } from "@/lib/share/page";
import { coachPath, lessonPath, previewText } from "@/lib/share/rules";

// A published lesson's shared page: no login needed. What may be shown is decided in lib/share/service.ts.
// The video, files, homework and live class need a login, exactly as before.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ lessonId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const lesson = await loadLesson((await params).lessonId);
  if (!lesson) return NOT_AVAILABLE;
  const about = lesson.description ?? `${lesson.subject} lesson with ${lesson.teacher.name} on Modern Talent Hub.`;
  return shareMetadata(`${lesson.title} · by ${lesson.teacher.name}`, previewText(about), lessonPath(lesson.id));
}

export default async function PublicLessonPage({ params }: Props) {
  const lesson = await loadLesson((await params).lessonId);
  if (!lesson) notFound();
  const path = lessonPath(lesson.id);
  const viewer = await viewerOrStudentPage(lesson.teacher.id, `/student/lessons/${lesson.id}`);

  return (
    <PublicShell path={path} viewer={viewer}>
      <div>
        <Badge tone="info">Lesson · {lesson.subject}</Badge>
        <h1 className="mt-2 font-head text-2xl font-extrabold break-words">{lesson.title}</h1>
      </div>

      <Link href={coachPath(lesson.teacher.id)}>
        <Card className="flex items-center gap-3">
          <Avatar name={lesson.teacher.name} src={lesson.teacher.avatarSrc} size="md" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold break-words">{lesson.teacher.name}</p>
            <p className="text-xs text-ink-faint break-words">{lesson.teacher.specialty ?? "Teacher"}</p>
          </div>
          <span className="keep-words text-sm font-semibold text-brand-cyan-deep">View profile</span>
        </Card>
      </Link>

      {lesson.description && <p className="whitespace-pre-line break-words text-sm text-ink-soft">{lesson.description}</p>}

      <Card className="flex flex-col gap-3">
        <p className="font-head text-lg font-extrabold">{priceLabel(lesson.price, lesson.billing)}</p>
        <NextStep path={path} viewer={viewer} actions={[{ label: "Open Lesson", primary: true }]} />
        <p className="text-xs text-ink-faint">Any video, files, homework and live class are for students who have logged in{lesson.price > 0 ? " and paid" : ""}.</p>
      </Card>
    </PublicShell>
  );
}
