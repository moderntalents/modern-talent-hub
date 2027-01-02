"use client";

import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import { isNativeApp } from "@/lib/native";

const never = () => () => {};

/** Opens the print window, where the paper is saved as a PDF under its own name or printed. */
export function PrintPaperButton({ fileName }: { fileName: string }) {
  const native = useSyncExternalStore(never, isNativeApp, () => false);
  if (native) return <p className="text-sm text-ink-soft">The Android app can&apos;t save PDFs. Please open this page in Chrome, at moderntalenthub.online.</p>;
  return (
    <div className="flex flex-col gap-1.5">
      <Button type="button" className="self-start" onClick={async () => {
        // A picture further down the page may not have been loaded yet.
        await Promise.all([...document.images].map((i) => { i.loading = "eager"; return i.decode().catch(() => {}); }));
        const title = document.title;
        document.title = fileName;
        window.addEventListener("afterprint", () => { document.title = title; }, { once: true });
        window.print();
      }}>Download PDF</Button>
      <p className="text-xs text-ink-faint">A window opens. Choose &quot;Save as PDF&quot; to download it, or choose your printer.</p>
    </div>
  );
}
