"use client";

import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Card";
import { ErrorBanner } from "@/components/ui/EmptyState";
import type { PaymentDecision } from "@/lib/supabase/types";
import { resolveReview } from "./actions";

export function ReviewForm({
  kind,
  id,
  receipt,
  canApprove,
  candidates,
}: {
  kind: "payment" | "callback";
  id: string;
  /** What M-Pesa reported, if anything; otherwise the administrator reads it off the statement. */
  receipt: string | null;
  canApprove: boolean;
  candidates: { id: string; label: string }[];
}) {
  const field = useId();
  const [decision, setDecision] = useState<PaymentDecision | "">("");
  const [typedReceipt, setTypedReceipt] = useState("");
  const [paymentId, setPaymentId] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const options: [PaymentDecision, string][] = [];
  if (canApprove) options.push(["approved", "Money received: complete the payment and enrol the student"]);
  if (kind === "payment") options.push(["not_paid", "No money received: the student may pay again"]);
  options.push(["refunded", "Money received and already refunded to the payer"]);
  if (kind === "callback") options.push(["dismissed", "Not a student payment"]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!decision) return setError("Choose a decision.");
    setError(null);
    startTransition(async () => {
      try {
        const result = await resolveReview({ kind, id, decision, reason, receipt: typedReceipt, paymentId });
        if (!result.ok) setError(result.message);
      } catch {
        setError("Could not save the decision. Please try again.");
      }
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 border-t border-line pt-3">
      <Field label="Decision" htmlFor={`${field}-decision`}>
        <Select id={`${field}-decision`} value={decision} onChange={(e) => setDecision(e.target.value as PaymentDecision)}>
          <option value="">Choose…</option>
          {options.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      {decision === "approved" && kind === "payment" && !receipt && (
        <Field label="M-Pesa receipt number" htmlFor={`${field}-receipt`} hint="Copy it from your M-Pesa statement.">
          <Input id={`${field}-receipt`} value={typedReceipt} onChange={(e) => setTypedReceipt(e.target.value)} autoComplete="off" />
        </Field>
      )}
      {decision === "approved" && kind === "callback" && (
        <Field label="Which payment is it for?" htmlFor={`${field}-payment`}>
          <Select id={`${field}-payment`} value={paymentId} onChange={(e) => setPaymentId(e.target.value)}>
            <option value="">Choose…</option>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {decision && (
        <>
          <Field label="What did you check?" htmlFor={`${field}-reason`} hint="At least 10 characters. Kept on record.">
            <Textarea id={`${field}-reason`} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <Button type="submit" loading={pending}>
            Save decision
          </Button>
        </>
      )}
      {error && <ErrorBanner message={error} />}
    </form>
  );
}
