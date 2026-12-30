import { ManagedGrid } from "@/components/hubs/ManagePages";
import { LinkButton } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { getSessionProfile } from "@/lib/auth";
import { isCoachApproved } from "@/lib/coach-approval";
import { listManaged } from "@/lib/hubs/service";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function TeacherHubsPage() {
  const { user } = (await getSessionProfile())!;
  if (!(await isCoachApproved(user.id))) {
    return <EmptyState title="Your teacher account is pending approval" description="Once an administrator approves it, you can start hubs and communities here." />;
  }
  const hubs = await listManaged(createAdminClient(), user.id);
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-head text-xl font-extrabold">Hubs &amp; Communities</h1>
          <p className="text-sm text-ink-soft">Short courses, clubs and groups that you run.</p>
        </div>
        {hubs.length > 0 && <LinkButton href="/teacher/hubs/new" compact>New hub or community</LinkButton>}
      </div>
      {hubs.length === 0 ? (
        <EmptyState
          title="Start your first hub or community"
          description="Teach a practical skill, or bring together people who share an interest. An administrator checks it before it is listed."
          action={<LinkButton href="/teacher/hubs/new">New hub or community</LinkButton>}
        />
      ) : (
        <ManagedGrid hubs={hubs} base="/teacher/hubs" />
      )}
    </div>
  );
}
