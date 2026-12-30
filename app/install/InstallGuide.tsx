"use client";

import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import { isNativeApp } from "@/lib/native";
import { askToInstall, deviceOf, isInAppBrowser, isInstalledApp, subscribeInstall, type Device } from "@/lib/pwa";

const STEPS: Record<Device, { title: string; steps: React.ReactNode[]; note?: string }> = {
  android: {
    title: "Android phone or tablet",
    steps: [
      <>Open this page in <strong>Chrome</strong>.</>,
      <>Tap the menu <strong>⋮</strong> at the top right.</>,
      <>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>, then <strong>Install</strong>.</>,
      <>Open <strong>MTH</strong> from your home screen and sign in.</>,
    ],
    note: "In Samsung Internet, tap the menu ☰, then “Add page to” and “Home screen”.",
  },
  iphone: {
    title: "iPhone or iPad",
    steps: [
      <>Open this page in <strong>Safari</strong>.</>,
      <>Tap <strong>Share</strong> (the square with an arrow pointing up). If you don&apos;t see it, tap <strong>⋯</strong> first.</>,
      <>Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</>,
      <>Open <strong>MTH</strong> from your home screen and sign in.</>,
    ],
  },
  computer: {
    title: "Computer",
    steps: [
      <>Open this page in <strong>Chrome</strong> or <strong>Edge</strong>.</>,
      <>Click the install icon at the right end of the address bar, or open the browser menu and choose <strong>Install</strong>.</>,
      <>Click <strong>Install</strong>. The app opens in its own window.</>,
    ],
    note: "In Safari on a Mac, choose File, then “Add to Dock”. Firefox can’t install it on every computer, but the website works there as usual.",
  },
};

type View = "all" | "inside" | "in-app-browser" | "ready" | Device;

/** Server: every device's steps, so the page also works without JavaScript. */
function currentView(): View {
  if (isNativeApp() || isInstalledApp()) return "inside";
  if (window.mthInstall) return "ready";
  if (isInAppBrowser(navigator.userAgent)) return "in-app-browser";
  return deviceOf(navigator.userAgent, navigator.maxTouchPoints);
}

function Steps({ device }: { device: Device }) {
  const { title, steps, note } = STEPS[device];
  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="font-head text-lg font-bold">{title}</h2>
      <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-ink-soft">
        {steps.map((step, i) => (
          <li key={i}>{step}</li>
        ))}
      </ol>
      {note && <p className="mt-3 text-xs text-ink-soft">{note}</p>}
    </section>
  );
}

export function InstallGuide() {
  const view = useSyncExternalStore<View>(subscribeInstall, currentView, () => "all");
  const [accepted, setAccepted] = useState(false);

  if (view === "inside") {
    return (
      <p role="status" className="rounded-2xl border border-line bg-surface p-5 text-center text-sm font-semibold">
        ✅ You are already using the app. There is nothing more to install.
      </p>
    );
  }

  if (accepted) {
    return (
      <p role="status" className="rounded-2xl border border-line bg-surface p-5 text-center text-sm font-semibold">
        ✅ The app is being installed. Look for MTH with your other apps, open it and sign in.
      </p>
    );
  }

  const here: Device[] = view === "android" || view === "iphone" || view === "computer" ? [view] : [];
  const others = (Object.keys(STEPS) as Device[]).filter((d) => !here.includes(d));

  return (
    <>
      {view === "ready" && (
        <Button
          type="button"
          className="w-full"
          onClick={() => void askToInstall().then((result) => setAccepted(result === "accepted"))}
        >
          📲 Install the app
        </Button>
      )}
      {view === "in-app-browser" && (
        <p role="status" className="rounded-2xl border border-line bg-surface p-5 text-sm">
          You opened this page inside another app, and it can&apos;t install from here. Open{" "}
          <strong>www.moderntalenthub.online/install</strong> in <strong>Chrome</strong> on Android, or in{" "}
          <strong>Safari</strong> on an iPhone.
        </p>
      )}
      {here.map((d) => (
        <Steps key={d} device={d} />
      ))}
      {view === "all" ? (
        others.map((d) => <Steps key={d} device={d} />)
      ) : (
        <details className="rounded-2xl border border-line bg-surface p-5 text-sm">
          <summary className="cursor-pointer font-semibold">
            {view === "ready" ? "Steps for each device" : "Using another device?"}
          </summary>
          <div className="mt-4 flex flex-col gap-4">
            {others.map((d) => (
              <Steps key={d} device={d} />
            ))}
          </div>
        </details>
      )}
    </>
  );
}
