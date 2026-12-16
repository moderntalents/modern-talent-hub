import { createClient } from "@/lib/supabase/server";
import { PAYMENTS_ENABLED_KEY, REVENUE_SPLIT } from "@/lib/constants";
import { requireRole } from "@/lib/auth";
import { missingMailerConfig } from "@/lib/mailer";
import { checkMpesaConfig, mpesaConfigProblems, type MpesaCheckStatus } from "@/lib/mpesa-config";
import { Card, Badge } from "@/components/ui/Card";
import { MpesaSignInTest } from "./MpesaSignInTest";
import { PaymentsToggle } from "./PaymentsToggle";

const CHECK: Record<MpesaCheckStatus, { tone: "success" | "warning" | "danger"; label: string }> = {
  ok: { tone: "success", label: "OK" },
  check: { tone: "warning", label: "Check" },
  wrong: { tone: "danger", label: "Wrong" },
  missing: { tone: "danger", label: "Missing" },
};

export default async function AdminSettingsPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const { data: paymentsSetting } = await supabase
    .from("platform_settings")
    .select("value")
    .eq("key", PAYMENTS_ENABLED_KEY)
    .maybeSingle();

  const paymentsOn = paymentsSetting?.value === true;
  const problems = mpesaConfigProblems();
  const missingMail = missingMailerConfig();

  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-head text-xl font-extrabold">Platform Settings</h1>

      <Card className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-head text-base font-bold">Payments</h2>
            <p className="text-xs text-ink-faint">
              {paymentsOn
                ? "Students pay for priced activities. Coaches never pay to join or to post."
                : "Priced activities show their price and \"Payments opening soon\", and can't be joined. Activities priced at 0 are free to join."}
            </p>
          </div>
          <Badge tone={paymentsOn ? "success" : "warning"}>{paymentsOn ? "ON" : "OFF"}</Badge>
        </div>
        <PaymentsToggle enabled={paymentsOn} />
      </Card>

      <Card className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-head text-base font-bold">M-Pesa setup</h2>
            <p className="text-xs text-ink-faint">
              Setting names only. Values are never shown here; change them in Vercel, then redeploy.
            </p>
          </div>
          <Badge tone={problems.length ? "danger" : "success"}>{problems.length ? "Not ready" : "Complete"}</Badge>
        </div>
        <ul className="flex flex-col gap-2">
          {checkMpesaConfig().map((c) => (
            <li key={c.name} className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="break-all text-sm font-semibold">{c.name}</p>
                {c.note && <p className="text-xs text-ink-faint">{c.note}</p>}
              </div>
              <Badge tone={CHECK[c.status].tone}>{CHECK[c.status].label}</Badge>
            </li>
          ))}
          <li className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">Alert emails</p>
              <p className="text-xs text-ink-faint">
                {missingMail.length ? `Missing: ${missingMail.join(", ")}` : "Sent when a payment needs checking."}
              </p>
            </div>
            <Badge tone={missingMail.length ? "danger" : "success"}>{missingMail.length ? "Missing" : "OK"}</Badge>
          </li>
        </ul>
        {problems.length > 0 && (
          <p className="text-sm font-semibold text-[var(--danger-text)]">
            No payment request is sent until every setting marked Missing or Wrong is fixed.
          </p>
        )}
        <MpesaSignInTest />
      </Card>

      <Card className="flex flex-col gap-2">
        <h2 className="font-head text-base font-bold">Revenue share</h2>
        <p className="text-sm text-ink-soft">
          Every student payment is split {REVENUE_SPLIT.teacherPct}% to the coach or teacher and{" "}
          {REVENUE_SPLIT.platformPct}% to Modern Talent Hub. Posting lessons and activities is free.
        </p>
      </Card>
    </div>
  );
}
