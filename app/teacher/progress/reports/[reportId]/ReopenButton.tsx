"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/EmptyState";
import { reopenTermReport } from "@/lib/progress/actions";

export function ReopenButton({ reportId, editHref }: { reportId: string; editHref: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reopen() {
    setPending(true);
    setError(null);
    try {
      const result = await reopenTermReport(reportId);
      if (result.ok) router.push(editHref);
      else setError(result.message);
    } catch {
      setError("We couldn't reach the server. Please try again.");
    } finally {
      setPending(false);
    }
  }

  if (!confirming) {
    return (
      <Button type="button" variant="outline" onClick={() => setConfirming(true)}>
        Reopen to correct
      </Button>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="text-sm text-ink-soft">The student won’t see this report until you publish it again.</p>
      {error && <ErrorBanner message={error} />}
      <div className="flex flex-wrap gap-2">
        <Button type="button" compact loading={pending} onClick={reopen}>
          Reopen report
        </Button>
        <Button type="button" compact variant="outline" disabled={pending} onClick={() => setConfirming(false)}>
          Leave it published
        </Button>
      </div>
    </div>
  );
}
