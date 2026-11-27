"use client";

import { useSyncExternalStore } from "react";
import { isNativeApp } from "@/lib/native";

// "Download the Android app" link for website visitors. Hidden inside the Android app itself.
const noop = () => () => {};
export const APK_URL = "/download/ModernTalentHub.apk";

export function AppDownloadLink({ className = "" }: { className?: string }) {
  // Server render: hidden; in the browser: shown unless this is the Android app.
  const show = useSyncExternalStore(noop, () => !isNativeApp(), () => false);
  if (!show) return null;
  return (
    <a
      href={APK_URL}
      download="ModernTalentHub.apk"
      className={className}
      title="After downloading, open the file and tap Install. If your phone asks, allow installs from this source."
    >
      📲 Download Android app
    </a>
  );
}
