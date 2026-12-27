"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isVideoFile } from "@/lib/uploads";
import { prepareVideoStreams, removeVideoStreams } from "@/lib/video-streams";
import { checkActivityEdit } from "@/lib/listing-edit";

async function requireOwner(activityId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in required.");

  const { data: activity } = await supabase
    .from("activities")
    .select("teacher_id")
    .eq("id", activityId)
    .single();
  if (!activity || activity.teacher_id !== user.id) throw new Error("Not found.");

  return { supabase, userId: user.id };
}

export async function attachActivityMaterial(params: {
  activityId: string;
  storagePath: string;
  fileName: string;
  fileType: string;
  fileSize: number;
}) {
  const { supabase } = await requireOwner(params.activityId);
  const { error } = await supabase.from("activity_materials").insert({
    activity_id: params.activityId,
    file_name: params.fileName,
    storage_path: params.storagePath,
    file_type: params.fileType,
    file_size: params.fileSize,
  });
  if (error) throw new Error(error.message);
  if (isVideoFile(params.fileType, params.fileName)) after(() => prepareVideoStreams("activity-materials", [params.storagePath]));
  revalidatePath(`/teacher/activities/${params.activityId}`);
}

export async function removeActivityMaterial(activityId: string, materialId: string) {
  const { supabase } = await requireOwner(activityId);
  const { data: material } = await supabase
    .from("activity_materials")
    .select("storage_path")
    .eq("id", materialId)
    .single();
  if (material) {
    await supabase.storage.from("activity-materials").remove([material.storage_path]);
    await removeVideoStreams("activity-materials", [material.storage_path]);
  }
  await supabase.from("activity_materials").delete().eq("id", materialId);
  revalidatePath(`/teacher/activities/${activityId}`);
}

// Edits an activity's details and price; a published activity stays published. Each payment keeps the amount
// it was made for (payment_transactions.amount), so a new price only affects later payments.
export async function updateActivity(activityId: string, formData: FormData): Promise<{ error?: string }> {
  const { supabase, userId } = await requireOwner(activityId);
  const checked = checkActivityEdit(formData);
  if (!checked.ok) return { error: checked.error };

  const { data, error } = await supabase
    .from("activities")
    .update(checked.values)
    .eq("id", activityId)
    .eq("teacher_id", userId)
    .select("id");
  if (error || !data?.length) {
    if (error) console.error("[activities] update failed:", error.message);
    return { error: "Your changes couldn't be saved. Please try again." };
  }
  revalidatePath(`/teacher/activities/${activityId}`);
  revalidatePath("/teacher/activities");
  return {};
}

export async function setActivityStatus(activityId: string, status: "draft" | "published") {
  const { supabase } = await requireOwner(activityId);
  const { error } = await supabase.from("activities").update({ status }).eq("id", activityId);
  if (error) throw new Error(error.message);
  revalidatePath(`/teacher/activities/${activityId}`);
  revalidatePath("/teacher/activities");
}
