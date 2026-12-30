"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Card";
import { ErrorBanner } from "@/components/ui/EmptyState";
import { PAYMENTS_SOON, type JoinOption } from "@/lib/enrolment";
import { enrolFree } from "./actions";

type PaymentPhase = "idle" | "awaiting_pin" | "checking" | "confirmed" | "failed" | "review";

const POLL_INTERVAL_MS = 3000;
const SLOW_POLL_INTERVAL_MS = 15_000;
const ASK_SAFARICOM_AFTER_MS = 30_000; // by now the confirmation normally has arrived by itself
const PROMPT_DEAD_AFTER_MS = 90_000; // Daraja STK prompts expire after ~60-90s.
const STOP_AFTER_MS = 20 * 60 * 1000; // the server goes on checking without the page

const STILL_CHECKING =
  "We're still checking this payment with M-Pesa. If you entered your PIN, please don't pay again. " +
  "This page updates by itself, and you can safely leave it and come back.";
const UNDER_REVIEW =
  "Your payment is being checked by our team. Please don't pay again. Contact support if you need help.";

// Joining an activity, or paying for a lesson or a hub: exactly one of activityId, lessonId and hubId.
export function SubscribeForm({
  activityId,
  lessonId,
  hubId,
  join,
  alreadySubscribed,
  openPayment = null,
}: {
  activityId?: string;
  lessonId?: string;
  hubId?: string;
  join: JoinOption;
  alreadySubscribed: boolean;
  /** An earlier payment that isn't settled yet. */
  openPayment?: { id: string; status: string } | null;
}) {
  const noun = lessonId ? "lesson" : hubId ? "hub" : "activity";
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<PaymentPhase>(
    openPayment?.status === "review" ? "review" : openPayment ? "checking" : "idle",
  );
  const [pending, startTransition] = useTransition();
  // Marks the current watch. Cleared when the page is left, which also ends the watching.
  const watching = useRef<object | null>(null);

  const openPaymentId = openPayment?.status === "pending" && !alreadySubscribed ? openPayment.id : null;
  useEffect(() => {
    if (openPaymentId) void watch(openPaymentId, PROMPT_DEAD_AFTER_MS);
    return () => {
      watching.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a different payment restarts it
  }, [openPaymentId]);

  // Watches for the REAL, verified outcome: the push response only means "the prompt was sent to the phone", never
  // that money moved. Only the server can settle a payment, from what Safaricom itself says. Early on this just
  // reads the status; later it also asks the server to check with Safaricom, in case the confirmation was lost.
  async function watch(transactionId: string, elapsed = 0) {
    const thisWatch = {};
    watching.current = thisWatch;
    const startedAt = Date.now() - elapsed;
    const isWatching = () => watching.current === thisWatch;

    while (isWatching() && Date.now() - startedAt < STOP_AFTER_MS) {
      const age = Date.now() - startedAt;
      if (age >= PROMPT_DEAD_AFTER_MS) {
        setPhase("checking");
        setMessage(null);
      }
      let status: string | undefined;
      try {
        const res =
          age >= ASK_SAFARICOM_AFTER_MS
            ? await fetch(`/api/mpesa/query/${transactionId}`, { method: "POST" })
            : await fetch(`/api/mpesa/status/${transactionId}`);
        if (res.ok) status = (await res.json()).status;
      } catch {
        // A network problem says nothing about the payment; the next round tries again.
      }
      if (!isWatching()) return;

      if (status === "completed") {
        setPhase("confirmed");
        setMessage(lessonId ? "Payment confirmed. Opening your lesson…" : hubId ? "Payment confirmed. You're in!" : "Payment confirmed — you're enrolled!");
        setError(null);
        router.refresh();
        return;
      }
      if (status === "review") {
        setPhase("review");
        setMessage(null);
        return;
      }
      if (status === "failed" || status === "cancelled" || status === "expired") {
        setPhase("failed");
        setMessage(null);
        setError("Payment was not completed (cancelled or insufficient funds). You can try again.");
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, age >= ASK_SAFARICOM_AFTER_MS ? SLOW_POLL_INTERVAL_MS : POLL_INTERVAL_MS));
    }
  }

  if (alreadySubscribed) {
    return <p className="text-sm font-semibold text-[var(--success-text)]">✓ You&apos;re enrolled in this {noun}.</p>;
  }

  if (join === "opening_soon") {
    return (
      <div>
        <p className="text-sm font-semibold">{PAYMENTS_SOON}</p>
        <p className="text-xs text-ink-faint">You&apos;ll be able to pay and {lessonId ? "open this lesson" : "join"} here once payments open.</p>
      </div>
    );
  }

  if (join === "free" && activityId) {
    return (
      <div className="flex flex-col gap-2">
        <Button
          onClick={() =>
            startTransition(async () => {
              setError(null);
              try {
                const result = await enrolFree(activityId);
                if (result.error) setError(result.error);
                else router.refresh();
              } catch {
                setError("Could not enrol. Please try again.");
              }
            })
          }
          loading={pending}
        >
          Enrol for free
        </Button>
        {error && <ErrorBanner message={error} />}
      </div>
    );
  }

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);
    setPhase("idle");
    try {
      const res = await fetch("/api/mpesa/stkpush", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...(lessonId ? { lessonId } : hubId ? { hubId } : { activityId }), phoneNumber: phone }),
      });
      const data = await res.json();
      if (!res.ok && data.transactionId) {
        // A request may already be on the phone: follow that one instead.
        setPhase("checking");
        void watch(data.transactionId, ASK_SAFARICOM_AFTER_MS);
        return;
      }
      if (!res.ok) throw new Error(data.error || "Payment could not be started.");
      setMessage(data.message);
      setPhase("awaiting_pin");
      void watch(data.transactionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment could not be started.");
    } finally {
      setLoading(false);
    }
  }

  if (phase === "checking" || phase === "review") {
    return (
      <p role="status" className="text-sm font-semibold text-[var(--warning-text)]">
        {phase === "review" ? UNDER_REVIEW : STILL_CHECKING}
      </p>
    );
  }

  return (
    <form onSubmit={pay} className="flex flex-col gap-3">
      <Field label="M-Pesa phone number" hint="You'll get an STK push prompt to enter your PIN.">
        <Input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="07XX XXX XXX"
          disabled={phase === "awaiting_pin"}
        />
      </Field>
      <Button type="submit" loading={loading || phase === "awaiting_pin"} disabled={phase === "awaiting_pin"}>
        {phase === "awaiting_pin" ? "Waiting for confirmation…" : "Pay with M-Pesa"}
      </Button>
      {message && phase !== "failed" && (
        <p className="text-sm font-medium text-[var(--success-text)]">{message}</p>
      )}
      {error && <ErrorBanner message={error} />}
    </form>
  );
}
