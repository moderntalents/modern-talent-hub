import { ShareButton } from "@/components/share/ShareButton";
import { lessonPath } from "@/lib/share/rules";
import { getSiteUrl } from "@/lib/site";

/** "Share Lesson", for published lessons only: a draft has nothing public to share. */
export function ShareLesson({ lesson, compact }: { lesson: { id: string; title: string; status: string }; compact?: boolean }) {
  if (lesson.status !== "published") return null;
  return (
    <ShareButton
      label="Share Lesson"
      compact={compact}
      url={`${getSiteUrl()}${lessonPath(lesson.id)}`}
      title={lesson.title}
      visible={["This lesson's title, subject and description", "Your name, photo and specialty"]}
      hidden="the video, web links you typed, files, homework, live class, students, and your phone, email and payment details."
    />
  );
}
