import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth";
import { activityLabel } from "@/lib/directory/rules";
import { Card } from "@/components/ui/Card";
import { EditActivityForm } from "./EditActivityForm";

export default async function EditActivityPage({ params }: { params: Promise<{ activityId: string }> }) {
  const { activityId } = await params;
  const session = await getSessionProfile();
  const supabase = await createClient();

  const { data: activity } = await supabase
    .from("activities")
    .select("id, category, activity_type, title, description, level, age_range, location, billing, price, status")
    .eq("id", activityId)
    .eq("teacher_id", session!.user.id)
    .is("archived_at", null)
    .maybeSingle();
  if (!activity) notFound();

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4">
      <div>
        <h1 className="font-head text-xl font-extrabold">Edit activity</h1>
        <p className="text-sm text-ink-soft">{activityLabel(activity.category, activity.activity_type)}</p>
      </div>
      <Card>
        <EditActivityForm activity={activity} />
      </Card>
    </div>
  );
}