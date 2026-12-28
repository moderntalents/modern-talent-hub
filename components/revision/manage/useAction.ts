"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Result } from "@/lib/revision/service";

/** Runs a change, shows what happened, and refreshes the page's data. */
export function useAction() {
  const router = useRouter();
  const [pending, begin] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const run = <T extends object>(work: () => Promise<Result<T>>, done: string | ((r: T) => string), after?: (r: T) => void) => {
    setMessage(null);
    begin(async () => {
      try {
        const r = await work();
        if (!r.ok) return setMessage({ ok: false, text: r.message });
        setMessage({ ok: true, text: typeof done === "string" ? done : done(r) });
        if (after) after(r);
        else router.refresh();
      } catch {
        setMessage({ ok: false, text: "We couldn't reach Modern Talent Hub. Check your internet and try again." });
      }
    });
  };
  return { run, pending, message };
}
