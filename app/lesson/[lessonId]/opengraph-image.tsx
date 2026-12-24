import { notFound } from "next/navigation";
import { CARD_SIZE, shareCard } from "@/lib/share/card";
import { loadLesson } from "@/lib/share/page";

export const alt = "Lesson on Modern Talent Hub";
export const size = CARD_SIZE;
export const contentType = "image/png";
export const dynamic = "force-dynamic";

export default async function Image({ params }: { params: Promise<{ lessonId: string }> }) {
  const lesson = await loadLesson((await params).lessonId);
  if (!lesson) notFound();
  return shareCard({ eyebrow: `Lesson · ${lesson.subject}`, title: lesson.title, line: `with ${lesson.teacher.name}`, person: lesson.teacher });
}
