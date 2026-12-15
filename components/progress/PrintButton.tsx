"use client";

import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import { isNativeApp } from "@/lib/native";

const never = () => () => {};

/** Opens the print window, which also offers "Save as PDF". The Android app can't print, so it is hidden there. */
export function PrintButton() {
  const available = useSyncExternalStore(
    never,
    () => !isNativeApp(),
    () => false,
  );
  if (!available) return null;
  return (
    <Button type="button" variant="outline" className="self-start print:hidden" onClick={() => window.print()}>
      Print or save as PDF
    </Button>
  );
}
