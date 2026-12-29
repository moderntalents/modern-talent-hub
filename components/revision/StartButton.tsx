"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/EmptyState";
import { startTest } from "@/lib/revision/actions";
import type { StartInput } from "@/lib/revision/service";

export type StartChoice = Omit<StartInput, "requestId">;

/** Starting a test. One request id per try, so a double tap or a slow connection can't make two tests. */
export function useStartTest() {
  const router = useRouter();
  const request = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, begin] = useTransition();
  const start = (choice: StartChoice) => {
    setError(null);
    request.current ??= crypto.randomUUID();
    const requestId = request.current;
    begin(async () => {
      try {
        const result = await startTest({ ...choice, requestId });
        request.current = null;
        if (result.ok) router.push(`/student/subjects/revision/test/${result.id}`);
        else setError(result.message);
      } catch {
        setError("We couldn't reach Modern Talent Hub. Check your internet and try again.");
      }
    });
  };
  return { start, pending, error };
}

export function StartButton({ choice, children, variant, className }: { choice: StartChoice; children: React.ReactNode; variant?: "primary" | "outline"; className?: string }) {
  const { start, pending, error } = useStartTest();
  return (
    <div className="flex flex-col gap-2">
      <Button type="button" variant={variant} loading={pending} onClick={() => start(choice)} className={className}>{children}</Button>
      {error && <div role="alert"><ErrorBanner message={error} /></div>}
    </div>
  );
}
