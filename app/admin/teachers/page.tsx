import { createClient } from "@/lib/supabase/server";
import { getTeacherPhonesForAdmin } from "@/lib/profile-phone";
import { formatKes } from "@/lib/constants";
import { Card, Badge } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ApproveButton } from "./ApproveButton";
import { ApprovalSwitch } from "./ApprovalSwitch";
import { COACH_APPROVAL_KEY } from "@/lib/coach-approval";

export default async function AdminTeachersPage() {
  const phones = await getTeacherPhonesForAdmin(); // checks the caller is an administrator
  const supabase = await createClient();
  const { data: teachers } = await supabase
    .from("teacher_profiles")
    .select("*, profiles(full_name, created_at)")
    .order("profile_id");
  const { error: notReady } = await supabase.from("teacher_profiles").select("approval_source").limit(1); // before migration 0041: no switch
  const { data: automatic } = await supabase.from("platform_settings").select("value").eq("key", COACH_APPROVAL_KEY).maybeSingle();

  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-head text-xl font-extrabold">Teacher Accounts</h1>
      {!notReady && <ApprovalSwitch on={automatic?.value === true} />}
      {teachers && teachers.length > 0 ? (
        <div className="flex flex-col gap-2">
          {teachers.map((t) => {
            const p = (t as unknown as { profiles: { full_name: string } | null }).profiles;
            return (
              <Card key={t.profile_id} className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold">{p?.full_name}</p>
                  <p className="text-xs text-ink-faint">{t.specialty ?? "—"} · {phones.get(t.profile_id)}</p>
                  <p className="text-xs font-semibold text-[var(--success-text)]">
                    Wallet: {formatKes(t.wallet_balance)}
                  </p>
                  <div className="mt-1 flex gap-1.5">
                    <Badge tone={t.approved ? "success" : "warning"}>{t.approved ? (t.approval_source === "automatic" ? "Approved automatically" : "Approved") : "Pending"}</Badge>
                  </div>
                </div>
                <ApproveButton profileId={t.profile_id} approved={t.approved} />
              </Card>
            );
          })}
        </div>
      ) : (
        <EmptyState title="No teacher accounts yet" />
      )}
    </div>
  );
}
