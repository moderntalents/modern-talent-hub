"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { isNativeApp } from "@/lib/native";
import { ANDROID_DOWNLOAD_PAGE } from "@/lib/android-app";

// "Download Android App" for website visitors. Hidden inside the Android app itself.
// It opens /download (version, size and the installation steps) rather than starting the
// download straight away, so people know what to expect before the file arrives.
const noop = () => () => {};

export function AndroidDownloadButton({ className = "", children }: { className?: string; children?: React.ReactNode }) {
  // Server render: hidden; in the browser: shown unless this is the Android app.
  const show = useSyncExternalStore(noop, () => !isNativeApp(), () => false);
  if (!show) return null;
  return (
    <Link href={ANDROID_DOWNLOAD_PAGE} className={className}>
      {children ?? "📲 Download Android App"}
    </Link>
  );
}
