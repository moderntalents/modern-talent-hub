"use client";

import { useState } from "react";
import { SubscribeForm } from "@/app/student/marketplace/[activityId]/SubscribeForm";
import { Button } from "@/components/ui/Button";
import { Card, Field, Textarea } from "@/components/ui/Card";
import { Note, smallAction } from "@/components/hubs/Note";
import { useAction } from "@/components/revision/manage/useAction";
import { joinOption } from "@/lib/enrolment";
import { joinHub, leaveHub } from "@/lib/hubs/actions";
import { hubPrice, type HubView } from "@/lib/hubs/rules";

/** Buying one book or video. The database decides who may; this only explains. */
export function BuyPanel({ hub, paymentsOn }: { hub: HubView; paymentsOn: boolean }) {
  const [delivery, setDelivery] = useState("");
  const [agreed, setAgreed] = useState(false);
  const { run, pending, message } = useAction();
  const status = hub.member_status;
  const free = hub.price === 0;

  return (
    <Card className="flex flex-col gap-3">
      <p className="font-head text-lg font-extrabold">{hubPrice(hub)}</p>

      {hub.access ? (
        <>
          <p className="text-sm font-semibold text-[var(--success-text)]">✓ {free ? "This is yours." : "You have bought this."}</p>
          <p className="text-sm text-ink-soft">
            {hub.physical ? "The seller has your details and will arrange it with you. If it doesn't come, report it below and our administrators will look into it." : "Your files are on this page. They stay here for you."}
          </p>
          {hub.delivery && <p className="whitespace-pre-line rounded-xl bg-surface-2 px-3 py-2 text-sm break-words">{hub.delivery}</p>}
        </>
      ) : status === "awaiting_payment" ? (
        <>
          {hub.delivery && (
            <div className="rounded-xl bg-surface-2 px-3 py-2 text-sm">
              <p className="font-semibold">The seller will get these details once you have paid:</p>
              <p className="mt-1 whitespace-pre-line break-words">{hub.delivery}</p>
            </div>
          )}
          <SubscribeForm hubId={hub.id} join={joinOption(hub.price, paymentsOn)} alreadySubscribed={false} openPayment={hub.open_payment} />
          <button type="button" disabled={pending} className={`${smallAction} self-start`} onClick={() => confirm("Cancel this order?") && run(() => leaveHub(hub.id), "Order cancelled.")}>
            Cancel this order
          </button>
        </>
      ) : hub.under_18 ? (
        <p className="text-sm text-ink-soft">Only adults can buy. Please ask your parent or guardian to buy it with their own account.</p>
      ) : hub.full ? (
        <p className="text-sm font-semibold">Sold out</p>
      ) : !hub.open || (status !== null && status !== "left") ? (
        <p className="text-sm text-ink-soft">You can&apos;t buy this right now.</p>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => joinHub(hub.id, agreed, delivery), free ? "It's yours." : "Now pay with M-Pesa.");
          }}
        >
          {hub.physical && (
            <Field label="Your name, phone number and where you want it" htmlFor="buy-delivery" hint="Read “How you get it” first. Only this seller and our administrators see this, once you have paid.">
              <Textarea id="buy-delivery" required minLength={10} maxLength={500} value={delivery} onChange={(e) => setDelivery(e.target.value)} />
            </Field>
          )}
          {hub.requirements && (
            <label className="flex min-h-11 items-start gap-3 text-sm">
              <input type="checkbox" required className="mt-0.5 h-5 w-5 shrink-0" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              <span>I have read “Before you buy”.</span>
            </label>
          )}
          <div>
            <Button type="submit" loading={pending}>{free ? "Get it free" : "Buy"}</Button>
          </div>
        </form>
      )}
      <Note message={message} />
    </Card>
  );
}
