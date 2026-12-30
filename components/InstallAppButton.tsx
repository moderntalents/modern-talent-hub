"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { isNativeApp } from "@/lib/native";
import { askToInstall, INSTALL_PAGE, isInstalledApp, subscribeInstall } from "@/lib/pwa";

// "Install the app" for website visitors. One tap installs it where the browser can do that;
// otherwise it opens /install with the steps. Hidden in the installed app and in the Android app.
export function InstallAppButton({ className = "", children }: { className?: string; children?: React.ReactNode }) {
  const router = useRouter();
  const show = useSyncExternalStore(subscribeInstall, () => !isNativeApp() && !isInstalledApp(), () => false);
  if (!show) return null;
  return (
    <Link
      href={INSTALL_PAGE}
      className={className}
      onClick={(event) => {
        if (!window.mthInstall) return;
        event.preventDefault();
        void askToInstall().then((result) => {
          if (result === "unavailable") router.push(INSTALL_PAGE);
        });
      }}
    >
      {children ?? "📲 Install the app"}
    </Link>
  );
}
