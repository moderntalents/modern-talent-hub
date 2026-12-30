import Image from "next/image";
import Link from "next/link";
import { LinkButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { Viewer } from "@/lib/share/page";
import { withNext } from "@/lib/share/rules";

/** The frame around a shared page: logo, log in / sign up (which come back to this page), and the page itself. */
export function PublicShell({ path, viewer = "visitor", children }: { path?: string; viewer?: Viewer; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/" className="flex min-h-11 items-center gap-2">
          <Image src="/icons/logo-mark.png" alt="" width={340} height={278} priority className="h-10 w-10 object-contain" />
          <span className="font-head text-sm font-bold">Modern Talent Hub</span>
        </Link>
        {viewer === "visitor" && (
          <nav className="flex gap-2" aria-label="Account">
            <LinkButton href={withNext("/login", path)} variant="outline" compact>
              Log in
            </LinkButton>
            <LinkButton href={withNext("/signup", path)} compact>
              Sign up
            </LinkButton>
          </nav>
        )}
      </header>
      <main className="flex flex-1 flex-col gap-5">{children}</main>
      <footer className="text-center text-xs text-ink-faint">
        <Link href="/privacy" className="font-semibold text-brand-cyan-deep">
          Privacy Policy
        </Link>
      </footer>
    </div>
  );
}

/** The next step for whoever is looking. Nothing here acts on its own: every action needs a student login. */
export function NextStep({ path, viewer, actions, centered }: { path: string; viewer: Viewer; actions: { label: string; icon?: React.ReactNode; primary?: boolean }[]; centered?: boolean }) {
  // Centred on a phone where the text around it is (the coach profile).
  const side = centered ? "items-center sm:items-start" : "items-start";
  if (viewer === "visitor") {
    return (
      <div className={`flex flex-col gap-2 ${side}`}>
        <div className="flex flex-wrap gap-2">
          {actions.map((a) => (
            <LinkButton key={a.label} href={withNext("/login", path)} variant={a.primary ? "primary" : "outline"} ariaLabel={a.icon ? a.label : undefined}>
              {a.icon ?? a.label}
            </LinkButton>
          ))}
        </div>
        <p className="text-xs text-ink-faint">You&apos;ll be asked to log in or sign up, then brought back here.</p>
      </div>
    );
  }
  if (viewer === "needs_age") {
    return (
      <div className={`flex flex-col gap-2 ${side}`}>
        <p className="text-sm text-ink-soft">One more step: finish setting up your account, then you&apos;ll come back here.</p>
        <LinkButton href={withNext("/age-check", path)}>Finish my account</LinkButton>
      </div>
    );
  }
  if (viewer === "waiting") {
    return (
      <div className={`flex flex-col gap-2 ${side}`}>
        <p className="text-sm text-ink-soft">
          Your parent or guardian needs to approve your account first. Keep this link and open it again once they have.
        </p>
        <LinkButton href={withNext("/consent-pending", path)} variant="outline">
          Check my approval
        </LinkButton>
      </div>
    );
  }
  return (
    <p className="text-sm text-ink-soft">
      {viewer === "owner" ? "This is what visitors see when they open your link." : "Liking, following, enrolling and opening lessons are for student accounts."}
    </p>
  );
}

/** Same words whatever the reason, so a link never says whether something exists. */
export function NotAvailable({ what }: { what: "profile" | "activity" | "lesson" | "page" }) {
  return (
    <PublicShell>
      <Card className="flex flex-col items-center gap-3 py-10 text-center">
        <h1 className="font-head text-xl font-extrabold">This {what} isn&apos;t available</h1>
        <p className="text-sm text-ink-soft">The link may be wrong, or the {what} isn&apos;t public at the moment.</p>
        <LinkButton href="/">Go to Modern Talent Hub</LinkButton>
      </Card>
    </PublicShell>
  );
}
