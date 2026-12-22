"use client";

import { useEffect, useState } from "react";
import { isNativeApp } from "@/lib/native";
import { ANDROID_DOWNLOAD_PAGE, ANDROID_RELEASE, isUpdateAvailable } from "@/lib/android-app";
import { SITE_URL } from "@/lib/legal";

// Android app only (renders nothing on the website). The app shows the live website, so this notice
// always knows the newest version from lib/android-app.ts. If the installed app is older, it shows
// a small banner with a "Download update" button. "Later" hides it for that version only.
// The download page opens in the phone's real browser (Chrome), which handles APK downloads; the
// app's own web view does not.

const DISMISSED_KEY = "mth-update-dismissed";

export function AppUpdateNotice() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!isNativeApp()) return;
    let cancelled = false;
    (async () => {
      try {
        if (localStorage.getItem(DISMISSED_KEY) === String(ANDROID_RELEASE.versionCode)) return;
        const { App } = await import("@capacitor/app");
        const info = await App.getInfo();
        if (!cancelled && isUpdateAvailable(info.build)) setShow(true);
      } catch {
        // Can't tell which version is installed: say nothing rather than nag.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!show) return null;

  async function openDownload() {
    const url = `${SITE_URL}${ANDROID_DOWNLOAD_PAGE}`;
    try {
      const { Browser } = await import("@capacitor/browser");
      await Browser.open({ url });
    } catch {
      window.open(url, "_blank");
    }
  }

  function later() {
    try {
      localStorage.setItem(DISMISSED_KEY, String(ANDROID_RELEASE.versionCode));
    } catch {
      // Storage unavailable: just hide it for now.
    }
    setShow(false);
  }

  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-[calc(var(--inset-bottom)+0.75rem)] z-50 mx-auto max-w-md rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow)] print:hidden"
    >
      <p className="text-sm font-semibold">A new version of the app is ready (v{ANDROID_RELEASE.version})</p>
      <p className="mt-1 text-xs text-ink-soft">Download it and tap Install. Your account and settings stay as they are.</p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => void openDownload()}
          className="inline-flex min-h-10 flex-1 items-center justify-center rounded-full bg-brand-cyan px-4 text-sm font-semibold text-ink"
        >
          Download update
        </button>
        <button
          type="button"
          onClick={later}
          className="inline-flex min-h-10 items-center justify-center rounded-full border border-line px-4 text-sm font-semibold text-ink-soft"
        >
          Later
        </button>
      </div>
    </div>
  );
}
