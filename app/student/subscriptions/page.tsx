import { createClient } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth";
import { formatKes, priceLabel } from "@/lib/constants";
import { getLessonPrices } from "@/lib/lessons";
import { hubTitles } from "@/lib/hubs/service";
import { KIND_NAME } from "@/lib/hubs/rules";
import { createAdminClient } from "@/lib/supabase/admin";
import { Card, Badge } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PAYMENT_VISIBLE_COLUMNS } from "@/lib/payment-columns";
import { kenyaDateTime } from "@/lib/kenya-time";

const STATUS_TONE = {
  active: "success",
  pending_payment: "warning",
  cancelled: "danger",
  expired: "danger",
} as const;

export default async function SubscriptionsPage() {
  const session = await getSessionProfile();
  const supabase = await createClient();

  const [{ data: subscriptions }, { data: transactions }] = await Promise.all([
    supabase
      .from("subscriptions")
      .select("*, activities(title, price, billing)")
      .eq("student_id", session!.user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("payment_transactions")
      .select(PAYMENT_VISIBLE_COLUMNS)
      .eq("student_id", session!.user.id)
      .order("created_at", { ascending: false }),
  ]);

  // A lesson that isn't paid for yet can't be read with the student's own login, so its title and price come from the server.
  const lessons = await getLessonPrices((subscriptions ?? []).flatMap((s) => (s.lesson_id ? [s.lesson_id] : [])));
  const hubs = await hubTitles(createAdminClient(), (subscriptions ?? []).flatMap((s) => (s.hub_id ? [s.hub_id] : [])));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-head text-xl font-extrabold">My Subscriptions</h1>
        <p className="text-sm text-ink-soft">Enrolments and payment history.</p>
      </div>

      {subscriptions && subscriptions.length > 0 ? (
        <div className="flex flex-col gap-2">
          {subscriptions.map((s) => {
            const activity = (s as unknown as { activities: { title: string; price: number; billing: string } | null }).activities;
            const hub = s.hub_id ? hubs.get(s.hub_id) : undefined;
            const lesson = s.lesson_id ? lessons.get(s.lesson_id) : undefined;
            return (
              <Card key={s.id} className="flex items-center justify-between">
                <div>
                  <p className="font-semibold">{s.lesson_id ? (lesson?.title ?? "Lesson") : s.hub_id ? (hub?.title ?? "Hubs & Communities") : (activity?.title ?? "Activity")}</p>
                  <p className="text-xs text-ink-faint">
                    {lesson ? `Lesson · ${priceLabel(lesson.price, lesson.billing)}` : ""}
                    {hub ? KIND_NAME[hub.kind] : ""}
                    {activity ? (activity.price > 0 ? formatKes(activity.price) : "Free") : ""}
                  </p>
                </div>
                <Badge tone={STATUS_TONE[s.status]}>{s.status.replace("_", " ")}</Badge>
              </Card>
            );
          })}
        </div>
      ) : (
        <EmptyState title="No subscriptions yet" description="Enrol in an activity or pay for a lesson to see it here." />
      )}

      <div>
        <h2 className="mb-2 font-head text-sm font-bold uppercase tracking-wide text-ink-faint">
          Payment history
        </h2>
        {transactions && transactions.length > 0 ? (
          <div className="flex flex-col gap-2">
            {transactions.map((t) => (
              <Card key={t.id} className="flex items-center justify-between">
                <div>
                  <p className="font-mono text-sm font-semibold">{formatKes(t.amount)}</p>
                  <p className="text-xs text-ink-faint">
                    {kenyaDateTime(t.created_at)}
                    {t.provider_reference ? ` · ${t.provider_reference}` : ""}
                  </p>
                </div>
                <Badge tone={t.status === "completed" ? "success" : t.status === "failed" ? "danger" : "warning"}>
                  {t.status}
                </Badge>
              </Card>
            ))}
          </div>
        ) : (
          <EmptyState title="No payments yet" />
        )}
      </div>
    </div>
  );
}
