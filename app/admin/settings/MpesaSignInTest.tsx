"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { checkMpesaSignIn, type SettingsActionState } from "./actions";

export function MpesaSignInTest() {
  const [result, setResult] = useState<SettingsActionState>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="outline"
        loading={pending}
        onClick={() =>
          startTransition(async () => {
            setResult(await checkMpesaSignIn().catch(() => ({ ok: false, message: "Could not run the check. Please try again." })));
          })
        }
      >
        Test the connection to Safaricom
      </Button>
      <p className="text-xs text-ink-faint">Only signs in. It sends no payment request and moves no money.</p>
      {result && (
        <p role="status" className={`text-sm font-semibold ${result.ok ? "text-[var(--success-text)]" : "text-[var(--danger-text)]"}`}>
          {result.message}
        </p>
      )}
    </div>
  );
}
