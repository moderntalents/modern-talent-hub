import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatKes } from "@/lib/constants";
import { linkCandidates, listAttentionItems, reasonText, type AttentionItem, type LinkCandidate } from "@/lib/payment-review";
import { Badge, Card } from "@/components/ui/Card";
import { EmptyState, ErrorBanner } from "@/components/ui/EmptyState";
import { ReviewForm } from "./ReviewForm";

const DECISIONS = { approved: "Approved", not_paid: "No money received", refunded: "Refunded", dismissed: "Not a student payment" };
const when = (iso: string) => new Date(iso).toLocaleString("en-KE", { timeZone: "Africa/Nairobi" });

async function load() {
  const admin = createAdminClient();
  const [items, history] = await Promise.all([
    listAttentionItems(admin),
    admin
      .from("payment_review_events")
      .select("id, created_at, decision, reason, receipt, admin:profiles(full_name)")
      .order("id", { ascending: false })
      .limit(20),
  ]);
  if (history.error) throw new Error(history.error.message);

  const candidates = new Map<number, LinkCandidate[]>();
  for (const i of items) {
    if (i.kind === "callback" && i.received_amount) candidates.set(i.callback_id!, await linkCandidates(admin, Number(i.received_amount)));
  }
  return { items, candidates, history: history.data ?? [] };
}

export default async function PaymentsToCheckPage() {
  await requireRole("admin"); // this page reads with the server's own access, so it checks for itself
  const data = await load().catch((err) => {
    console.error("[admin/payments]", err instanceof Error ? err.message : err);
    return null;
  });

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-head text-xl font-extrabold">Payments to check</h1>
        <p className="text-sm text-ink-soft">
          These can&apos;t be settled automatically. Compare each one with your M-Pesa statement before deciding. A decision
          is final and is kept on record.
        </p>
      </div>

      {!data && <ErrorBanner message="Couldn't load payments. Please try again." />}
      {data?.items.length === 0 && <EmptyState title="Nothing to check" />}
      {data?.items.map((i) => <Item key={i.item_key} item={i} candidates={data.candidates.get(i.callback_id ?? -1) ?? []} />)}

      {data && data.history.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="font-head text-base font-bold">Recent decisions</h2>
          {data.history.map((h) => (
            <Card key={h.id}>
              <p className="text-sm font-semibold">
                {DECISIONS[h.decision]}
                {h.receipt ? ` · Receipt ${h.receipt}` : ""}
              </p>
              <p className="break-words text-sm text-ink-soft">{h.reason}</p>
              <p className="text-xs text-ink-faint">
                {(h as unknown as { admin: { full_name: string } | null }).admin?.full_name} · {when(h.created_at)}
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function Item({ item: i, candidates }: { item: AttentionItem; candidates: LinkCandidate[] }) {
  const facts: [string, string][] = [
    ["Price", i.amount === null ? "" : formatKes(Number(i.amount))],
    ["M-Pesa reported", i.received_amount === null ? "" : formatKes(Number(i.received_amount))],
    ["Receipt", i.receipt ?? ""],
    ["Phone", i.payer_phone ?? ""],
    ["Waiting since", when(i.opened_at)],
  ];
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold">
            {i.kind === "payment" ? `${i.student_name}: ${i.activity_title ?? "Hub or community"} (${i.coach_name})` : "Confirmation without a payment"}
          </p>
          <p className="text-sm text-ink-soft">{reasonText(i.reason)}</p>
          {i.already_covered && (
            <p className="text-sm font-semibold text-[var(--warning-text)]">
              This student is already enrolled through another payment, so any money received here should be refunded.
            </p>
          )}
        </div>
        <Badge tone="warning">{i.kind === "payment" ? "Review" : "Unmatched"}</Badge>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        {facts.filter(([, v]) => v).map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-ink-faint">{k}</dt>
            <dd className="break-words">{v}</dd>
          </div>
        ))}
      </dl>
      <ReviewForm
        kind={i.kind}
        id={i.kind === "payment" ? i.payment_id! : String(i.callback_id)}
        receipt={i.receipt}
        canApprove={
          i.kind === "payment"
            ? !i.already_covered && (i.received_amount === null || Number(i.received_amount) === Number(i.amount))
            : candidates.length > 0
        }
        candidates={candidates}
      />
    </Card>
  );
}
