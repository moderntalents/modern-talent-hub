import { EditHubPage } from "@/components/hubs/ManagePages";
import { requireRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ hubId: string }> }) {
  await requireRole("teacher");
  return <EditHubPage base="/teacher/hubs" hubId={(await params).hubId} />;
}
