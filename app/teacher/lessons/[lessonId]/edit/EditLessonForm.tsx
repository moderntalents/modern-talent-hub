"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, LinkButton } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Card";
import { ErrorBanner } from "@/components/ui/EmptyState";
import { LessonPricingFields } from "@/components/LessonPricingFields";
import { EDUCATION_LEVELS } from "@/lib/education";
import { updateLesson } from "../actions";

export function EditLessonForm({
  lesson,
  isLive,
  subjects,
}: {
  lesson: {
    id: string;
    subject_id: string;
    title: string;
    description: string | null;
    video_url: string | null;
    status: "draft" | "published";
    price: number;
    billing: string;
  };
  isLive: boolean;
  subjects: { id: string; name: string; level: string }[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    setError(null);
    setPending(true);
    try {
      const result = await updateLesson(lesson.id, formData);
      if (result.error) setError(result.error);
      else router.push(`/teacher/lessons/${lesson.id}`);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Field label="Subject" htmlFor="subjectId">
        <Select id="subjectId" name="subjectId" defaultValue={lesson.subject_id} required>
          {EDUCATION_LEVELS.map((l) => {
            const inLevel = subjects.filter((s) => s.level === l.code);
            return inLevel.length > 0 ? (
              <optgroup key={l.code} label={l.name}>
                {inLevel.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
        </Select>
      </Field>
      <Field label="Lesson title" htmlFor="title">
        <Input id="title" name="title" defaultValue={lesson.title} required />
      </Field>
      <Field label="Description (optional)" htmlFor="description">
        <Textarea id="description" name="description" defaultValue={lesson.description ?? ""} />
      </Field>
      <LessonPricingFields billing={lesson.billing} price={Number(lesson.price)} />
      <p className="-mt-2 text-xs text-ink-faint">
        A new price applies to payments made from now on. Students who already paid keep the time they paid for. If you put a
        price on a free lesson, students must pay before they can open it again.
      </p>
      {!isLive && (
        <Field
          label="Video link (optional)"
          htmlFor="videoUrl"
          hint="A YouTube or Vimeo link. Clear it to take the video off the lesson. To change an uploaded video file, use “Videos and files” on the lesson page."
        >
          <Input id="videoUrl" name="videoUrl" type="url" defaultValue={lesson.video_url ?? ""} placeholder="https://youtube.com/watch?v=…" />
        </Field>
      )}

      {lesson.status === "published" && (
        <p className="text-xs text-ink-faint">This lesson is published, so students see your changes as soon as you save.</p>
      )}
      {error && <ErrorBanner message={error} />}

      <div className="grid grid-cols-2 gap-3">
        <LinkButton href={`/teacher/lessons/${lesson.id}`} variant="outline" compact>
          Cancel
        </LinkButton>
        <Button type="submit" loading={pending} compact>
          Save changes
        </Button>
      </div>
    </form>
  );
}