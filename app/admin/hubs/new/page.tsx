import { NewHubPage } from "@/components/hubs/ManagePages";
import { requireRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireRole("admin");
  return <NewHubPage base="/admin/hubs" />;
}
