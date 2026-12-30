"use client";

import { useEffect } from "react";
import { isNativeApp } from "@/lib/native";

export function RegisterServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      // "?pwa=1" adds the offline page. The Android app has its own, so it keeps the plain worker.
      navigator.serviceWorker.register(isNativeApp() ? "/sw.js" : "/sw.js?pwa=1").catch(() => {
        // Non-fatal — the app works fine without offline shell caching.
      });
    }
  }, []);

  return null;
}
