import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth";
import { Card } from "@/components/ui/Card";
import { EditLessonForm } from "./EditLessonForm";

export default async function EditLessonPage({ params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  const session = await getSessionProfile();
  const supabase = await createClient();

  const { data: lesson } = await supabase
    .from("lessons")
    .select("id, subject_id, title, description, video_url, status, price, billing")
    .eq("id", lessonId)
    .eq("teacher_id", session!.user.id)
    .maybeSingle();
  if (!lesson) notFound();

  const [{ data: live }, { data: subjects }] = await Promise.all([
    supabase.from("live_sessions").select("id").eq("lesson_id", lessonId).maybeSingle(),
    supabase.from("subjects").select("id, name, level, active").order("order_index"),
  ]);

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4">
      <h1 className="font-head text-xl font-extrabold">Edit lesson</h1>
      <Card>
        <EditLessonForm
          lesson={lesson}
          isLive={!!live}
          // Active subjects, plus the lesson's own one if it has since been hidden.
          subjects={(subjects ?? []).filter((s) => s.active || s.id === lesson.subject_id)}
        />
      </Card>
    </div>
  );
}