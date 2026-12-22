import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ANDROID_DOWNLOAD_PATH, ANDROID_RELEASE } from "@/lib/android-app";
import { SITE_URL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Download the Android app — Modern Talent Hub",
  description: `Download the official Modern Talent Hub Android app, version ${ANDROID_RELEASE.version}, and install it in a few steps.`,
};

// A public page: no login needed. The button goes to /download/android, which sends the browser to
// the signed APK attached to the GitHub Release (see lib/android-app.ts).
export default function DownloadPage() {
  const r = ANDROID_RELEASE;
  const pageAddress = `${SITE_URL.replace(/^https?:\/\//, "")}/download`;

  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="inline-flex items-center rounded-[22px] border border-line bg-surface px-6 py-4 shadow-[var(--shadow)]">
          <Image src="/icons/logo-source.png" alt="Modern Talent Hub" width={140} height={98} priority />
        </div>
        <div>
          <h1 className="font-head text-2xl font-extrabold">Modern Talent Hub for Android</h1>
          <p className="mt-1 text-sm text-ink-soft">
            The official app for students, parents, teachers and coaches. Same account as the website.
          </p>
        </div>

        {/* A plain link, not next/link: it leaves the site for the APK file. */}
        <a
          href={ANDROID_DOWNLOAD_PATH}
          className="keep-words inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-brand-cyan px-6 text-base font-bold text-ink transition-colors hover:bg-brand-cyan-deep hover:text-white"
        >
          📲 Download Android App
        </a>
        <p className="text-xs text-ink-faint">
          Version {r.version} · {r.sizeLabel} · Android 7.0 or newer
        </p>
      </div>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-head text-lg font-bold">How to install</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-ink-soft">
          <li>Tap <strong>Download Android App</strong> above. The file <code className="text-xs">{r.fileName}</code> downloads.</li>
          <li>Open it from the notification, or from <strong>Files → Downloads</strong>.</li>
          <li>
            If your phone asks, tap <strong>Settings</strong> and allow <strong>Install unknown apps</strong> for your browser,
            then go back.
          </li>
          <li>Tap <strong>Install</strong>, then <strong>Open</strong>, and sign in with your usual account.</li>
        </ol>
        <p className="mt-3 text-xs text-ink-faint">
          Had an older Modern Talent Hub app from before December 2026? Uninstall it first — it no longer works and
          your phone will not update it.
        </p>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-head text-lg font-bold">On a computer or iPhone?</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-ink-soft">
          <li>
            The app is for Android phones and tablets. Open <strong>{pageAddress}</strong> on your Android phone to
            download it there.
          </li>
          <li>
            On a computer or an iPhone, simply use the website:{" "}
            <Link href="/login" className="font-semibold text-brand-cyan-deep">
              sign in here
            </Link>
            . Everything works the same.
          </li>
        </ul>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-head text-lg font-bold">Updates</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-ink-soft">
          <li>Lessons, activities and new features appear in the app automatically — no update needed.</li>
          <li>
            Now and then we release a new version of the app itself. When we do, the app shows a notice with a{" "}
            <strong>Download update</strong> button. Download it from this page and tap <strong>Install</strong> — your
            account and settings stay as they are.
          </li>
          <li>Only download the app from this page. We will never send the app file by WhatsApp, SMS or email.</li>
        </ul>
        <h3 className="mt-4 text-sm font-bold">What&apos;s in version {r.version}</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-soft">
          {r.whatsNew.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>

      <details className="rounded-2xl border border-line bg-surface p-5 text-sm text-ink-soft">
        <summary className="cursor-pointer font-semibold text-ink">For the technically minded</summary>
        <p className="mt-3">
          Package <code className="text-xs">com.moderntalentshub.app</code>, version {r.version} (build {r.versionCode}).
          SHA-256 checksum of the file:
        </p>
        <p className="mt-1 break-all font-mono text-xs">{r.sha256}</p>
      </details>

      <p className="text-center text-xs text-ink-faint">
        <Link href="/" className="font-semibold text-brand-cyan-deep">
          Back to Modern Talent Hub
        </Link>
        {" · "}
        <Link href="/privacy" className="font-semibold text-brand-cyan-deep">
          Privacy Policy
        </Link>
      </p>
    </main>
  );
}
