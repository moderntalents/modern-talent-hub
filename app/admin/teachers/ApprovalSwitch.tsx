"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Badge, Card } from "@/components/ui/Card";
import { setAutomaticCoachApproval } from "./actions";

export function ApprovalSwitch({ on }: { on: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function change() {
    if (!on && !window.confirm("Approve new coaches and teachers automatically? They will be able to publish lessons and message students before anyone at MTH has checked who they are.")) return;
    setError(null);
    startTransition(async () => {
      const result = await setAutomaticCoachApproval(!on);
      if (!result.ok) setError(result.message);
    });
  }

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-head text-base font-bold">How new coaches and teachers are approved</h2>
        <Badge tone={on ? "warning" : "success"}>{on ? "Automatic" : "Manual"}</Badge>
      </div>
      <p className="text-sm text-ink-soft">
        {on
          ? "A new coach is approved at first log-in if their email is confirmed, they are an adult, and their name, subject and phone number are filled in and not used by another coach. Everyone else waits for you below."
          : "Every new coach waits below until you approve them."}
      </p>
      <p className="text-xs text-ink-soft">
        Automatic approval cannot check who a person really is, and coaches can message students. It is for people who register after you turn it on. If you revoke a coach, only you can approve them again.
        Students never wait for you: adults start at once, and under-18s start when their parent or guardian agrees.
      </p>
      <div><Button variant={on ? "primary" : "outline"} loading={pending} onClick={change}>{on ? "Go back to manual" : "Turn on automatic"}</Button></div>
      {error && <p className="text-xs font-medium text-[var(--danger-text)]">{error}</p>}
    </Card>
  );
}
