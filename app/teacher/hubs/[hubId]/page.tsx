import { ManageHubPage } from "@/components/hubs/ManagePages";
import { requireRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: Promise<{ hubId: string }>; searchParams: Promise<{ saved?: string }> }) {
  await requireRole("teacher");
  return <ManageHubPage base="/teacher/hubs" hubId={(await params).hubId} saved={(await searchParams).saved} />;
}
