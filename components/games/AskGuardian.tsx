"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { askMyGuardian } from "@/lib/games/actions";
import type { CallRight } from "@/lib/games/rules";

/** For under-18s: playing is open to them, calls need their parent or guardian's yes. */
export function AskGuardian({ right }: { right: Extract<CallRight, "ask" | "asked" | "declined"> }) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, begin] = useTransition();
  const send = () => begin(async () => {
    const r = await askMyGuardian().catch(() => ({ ok: false, message: "We couldn't reach Modern Talent Hub. Please try again." }) as const);
    setMessage(r.ok ? { ok: true, text: `We emailed ${r.sentTo}. Once they answer, calls open by themselves.` } : { ok: false, text: r.message });
  });
  return (
    <div className="flex flex-col items-start gap-2 text-sm text-ink-soft">
      <p>{{
        ask: "You can play without calls. To use them, your parent or guardian needs to say yes first.",
        asked: "We are waiting for your parent or guardian to answer our email about calls.",
        declined: "Your parent or guardian said no to calls. You can still play.",
      }[right]}</p>
      {message ? <p role="status" className={message.ok ? "text-[var(--success-text)]" : "text-[var(--danger-text)]"}>{message.text}</p>
        : <Button compact variant="outline" loading={pending} onClick={send}>{right === "ask" ? "Ask my parent or guardian" : "Send the email again"}</Button>}
    </div>
  );
}
