"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { FAITHS, FAITH_COOKIE, type Faith } from "@/lib/revision/faith";

/** Remembers the choice on this phone only, for the Revision Centre's own pages. */
function useFaith() {
  const router = useRouter();
  const [pending, begin] = useTransition();
  const choose = (faith: Faith | null) => {
    document.cookie = `${FAITH_COOKIE}=${faith ?? ""}; path=/student/subjects/revision; max-age=${faith ? 31536000 : 0}; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
    begin(() => router.refresh());
  };
  return { choose, pending };
}

/** CRE or IRE: a grown-up picks one, so a small child is never shown the other. */
export function FaithChoice() {
  const { choose, pending } = useFaith();
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-ink-soft"><span className="font-semibold">For the grown-up:</span> choose one. Your child will see only that one on this phone.</p>
      {FAITHS.map((f) => <Button key={f.id} type="button" variant="outline" disabled={pending} onClick={() => choose(f.id)} className="w-full"><span aria-hidden="true">{f.icon} </span>{f.name}</Button>)}
    </div>
  );
}

export function ChangeFaith() {
  const { choose, pending } = useFaith();
  return <button type="button" disabled={pending} onClick={() => choose(null)} className="flex min-h-11 items-center self-start text-sm font-semibold text-brand-cyan-deep">For the grown-up: change CRE or IRE</button>;
}
