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
    return <EmptyState title="Your teacher account is pending approval" description="Once an administrator approves it, you can start hubs and communities, and sell books and videos, here." />;
  }
  const hubs = await listManaged(createAdminClient(), user.id);
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-head text-xl font-extrabold">Hubs &amp; Communities</h1>
          <p className="text-sm text-ink-soft">Short courses, clubs and groups that you run, and books and videos that you sell.</p>
        </div>
        {hubs.length > 0 && <LinkButton href="/teacher/hubs/new" compact>New listing</LinkButton>}
      </div>
      {hubs.length === 0 ? (
        <EmptyState
          title="Add your first listing"
          description="Teach a practical skill, bring together people who share an interest, or sell your own book or video. An administrator checks it before it is listed."
          action={<LinkButton href="/teacher/hubs/new">New listing</LinkButton>}
        />
      ) : (
        <ManagedGrid hubs={hubs} base="/teacher/hubs" />
      )}
    </div>
  );
}
