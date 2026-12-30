"use client";

import { useState } from "react";
import { SubscribeForm } from "@/app/student/marketplace/[activityId]/SubscribeForm";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Note, smallAction } from "@/components/hubs/Note";
import { useAction } from "@/components/revision/manage/useAction";
import { joinOption } from "@/lib/enrolment";
import { joinHub, leaveHub, resendGuardianEmail } from "@/lib/hubs/actions";
import { KIND_NOUN, hubPrice, type HubView } from "@/lib/hubs/rules";
import { formatSchedule } from "@/lib/live/status";

/** Where this student is in joining, and the one next step. The database decides; this only explains. */
export function JoinPanel({ hub, paymentsOn }: { hub: HubView; paymentsOn: boolean }) {
  const [agreed, setAgreed] = useState(false);
  const { run, pending, message } = useAction();
  const noun = KIND_NOUN[hub.kind];
  const status = hub.member_status;
  const waiting = status === "awaiting_guardian" || status === "awaiting_organiser" || status === "awaiting_payment";
  const paid = hub.price > 0;

  const leave = (text: string) => (
    <button
      type="button"
      disabled={pending}
      className={`${smallAction} self-start`}
      onClick={() => {
        const lose = paid && hub.access ? " You won't get money back automatically for time you have paid for." : "";
        if (confirm(`${text}?${lose}`)) run(() => leaveHub(hub.id), "Done.");
      }}
    >
      {text}
    </button>
  );

  const payment = <SubscribeForm hubId={hub.id} join={joinOption(hub.price, paymentsOn)} alreadySubscribed={false} openPayment={hub.open_payment} />;

  return (
    <Card className="flex flex-col gap-3">
      <p className="font-head text-lg font-extrabold">{hubPrice(hub)}</p>

      {hub.access && (
        <>
          <p className="text-sm font-semibold text-[var(--success-text)]">✓ You&apos;re in this {noun}.</p>
          {hub.paid_until && <p className="text-sm text-ink-soft">Paid until {formatSchedule(hub.paid_until)}. You choose whether to pay again; nothing is taken automatically.</p>}
          {leave(`Leave this ${noun}`)}
        </>
      )}

      {status === "awaiting_guardian" && (
        <>
          <p className="text-sm font-semibold">Waiting for your parent or guardian</p>
          <p className="text-sm text-ink-soft">
            {hub.guardian_emailed
              ? "We emailed the parent or guardian on your account. Once they say yes, this page moves on."
              : "We need your parent or guardian's yes before you can join."}
          </p>
          <div>
            <Button variant="outline" loading={pending} onClick={() => run(() => resendGuardianEmail(hub.id), (r) => `Email sent to ${r.sentTo}.`)}>
              {hub.guardian_emailed ? "Send the email again" : "Email my parent or guardian"}
            </Button>
          </div>
        </>
      )}
      {status === "awaiting_organiser" && (
        <>
          <p className="text-sm font-semibold">Waiting for the organiser</p>
          <p className="text-sm text-ink-soft">The organiser checks everyone who asks to join. Look here again later.</p>
        </>
      )}
      {status === "awaiting_payment" && payment}
      {waiting && leave("Cancel my request")}

      {hub.expired && (
        <>
          <p className="text-sm font-semibold">The time you paid for has ended. Pay again to open it.</p>
          {payment}
          {leave(`Leave this ${noun}`)}
        </>
      )}
      {status === "active" && !hub.access && !hub.expired && (
        <>
          {payment}
          {leave(`Leave this ${noun}`)}
        </>
      )}

      {status === "guardian_declined" && <p className="text-sm text-ink-soft">Your parent or guardian said no to this one. If they change their mind, they can write to Modern Talent Hub.</p>}
      {(status === "declined" || status === "removed") && <p className="text-sm text-ink-soft">The organiser hasn&apos;t accepted you here. Contact Modern Talent Hub if you think this is a mistake.</p>}

      {(status === null || status === "left") &&
        (hub.open && hub.full ? (
          <p className="text-sm text-ink-soft">This is full right now. Look here again later: a place may open up.</p>
        ) : hub.open ? (
          <>
            {hub.under_18 && <p className="text-sm text-ink-soft">You&apos;re under 18, so we&apos;ll email your parent or guardian and ask for their yes first.</p>}
            {hub.join_mode === "approval" && <p className="text-sm text-ink-soft">The organiser checks everyone who asks to join{paid ? ", before you pay" : ""}.</p>}
            {hub.requirements && (
              <label className="flex min-h-11 items-start gap-3 text-sm">
                <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                <span>I have read “Before you join” and it is true for me.</span>
              </label>
            )}
            <div>
              <Button
                loading={pending}
                disabled={!!hub.requirements && !agreed}
                onClick={() => run(() => joinHub(hub.id, agreed), (r) => r.note ?? "Done.")}
              >
                {hub.join_mode === "approval" ? "Ask to join" : `Join this ${noun}`}
              </Button>
            </div>
          </>
        ) : (
          <p className="text-sm text-ink-soft">This isn&apos;t open to new people right now.</p>
        ))}
      <Note message={message} />
    </Card>
  );
}
