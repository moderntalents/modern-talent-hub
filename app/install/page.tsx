import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { InstallGuide } from "./InstallGuide";

export const metadata: Metadata = {
  title: "Install the app — Modern Talent Hub",
  description: "Add Modern Talent Hub to your phone, tablet or computer in a few taps. Free, with no file to download.",
};

// A public page: no login needed. Old links to /download come here too.
export default function InstallPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="inline-flex items-center rounded-[22px] border border-line bg-surface px-6 py-4 shadow-[var(--shadow)]">
          <Image src="/icons/logo-source.png" alt="Modern Talent Hub" width={140} height={98} priority />
        </div>
        <div>
          <h1 className="font-head text-2xl font-extrabold">Install Modern Talent Hub</h1>
          <p className="mt-1 text-sm text-ink-soft">
            For students, parents, teachers and coaches. It&apos;s free, and you use the same account as on the website.
          </p>
        </div>
      </div>

      <InstallGuide />

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-head text-lg font-bold">Good to know</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-ink-soft">
          <li>There is no file to download, and it takes very little space.</li>
          <li>It updates by itself. You always have the newest version.</li>
          <li>You need the internet for lessons, tests and messages.</li>
          <li>Already have our Android app? It keeps working, so you don&apos;t need to change anything.</li>
        </ul>
      </section>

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
