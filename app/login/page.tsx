"use client";

import { Suspense, useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { Card, Field, Input } from "@/components/ui/Card";
import { ErrorBanner } from "@/components/ui/EmptyState";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { friendlyAuthError, safeNextPath } from "@/lib/auth-errors";
import { rememberReturn } from "@/lib/share/return-cookie";
import { sharedPath, withNext } from "@/lib/share/rules";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  // Still true while the dashboard is on its way, so the button never looks as if nothing happened.
  const [opening, startOpening] = useTransition();
  const loading = signingIn || opening;
  const [error, setError] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);

  // /auth/callback redirects OAuth failures here as ?error=... — surface it
  // instead of silently landing on a blank login page.
  useEffect(() => {
    const oauthError = params.get("error");
    if (oauthError) setError(friendlyAuthError(oauthError));
  }, [params]);

  // Google sign-in leaves this page, so remember the shared page someone came from (or forget an old one).
  const next = params.get("next");
  useEffect(() => rememberReturn(next), [next]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email || !password) {
      setError("Enter your email and password.");
      return;
    }

    setSigningIn(true);
    setError(null);
    setNeedsVerification(false);

    try {
      const supabase = createClient();
      const { data, error: signInError } = await supabase.auth.signInWithPassword({ email, password });

      if (signInError) {
        console.error("[login] signInWithPassword failed:", signInError.message);
        setError(friendlyAuthError(signInError.message));
        setNeedsVerification(/email not confirmed/i.test(signInError.message));
        return;
      }

      let target = safeNextPath(next);
      if (!target) {
        const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).single();
        target = `/${profile?.role ?? "student"}`;
      }

      rememberReturn(null);
      startOpening(() => {
        router.push(target);
        router.refresh();
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSigningIn(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-5 p-6">
      <div className="text-center">
        <h1 className="font-head text-2xl font-extrabold">Welcome back</h1>
        <p className="mt-1 text-sm text-ink-soft">
          {sharedPath(next) ? "Log in, and we'll take you back to the page you opened." : "Log in to Modern Talent Hub."}
        </p>
      </div>

      <Card>
        <div className="flex flex-col gap-4">
          <GoogleButton label="Continue with Google" onError={setError} disabled={loading} />
          <div className="flex items-center gap-3 text-xs font-medium uppercase tracking-wide text-ink-faint">
            <span className="h-px flex-1 bg-line" />
            or log in with email
            <span className="h-px flex-1 bg-line" />
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
          <Field label="Email">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoFocus />
          </Field>
          <Field label="Password">
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <div className="-mt-2 text-right">
            <Link href="/forgot-password" className="text-sm font-semibold text-brand-cyan-deep">
              Forgot your password?
            </Link>
          </div>

          {error && <ErrorBanner message={error} />}
          {needsVerification && (
            <Link href={withNext("/signup", next)} className="-mt-2 text-center text-sm font-semibold text-brand-cyan-deep">
              Register again to get a new verification code
            </Link>
          )}

          <Button type="submit" loading={loading} className="w-full">
            Log in
          </Button>
        </form>
      </Card>

      <p className="text-center text-sm text-ink-soft">
        New to Modern Talent Hub?{" "}
        <Link href={withNext("/signup", next)} className="font-semibold text-brand-cyan-deep">
          Create an account
        </Link>
      </p>

      <p className="text-center text-xs text-ink-faint">
        <Link href="/privacy" className="font-semibold text-brand-cyan-deep">
          Privacy Policy
        </Link>
        {" · "}
        <Link href="/delete-account" className="font-semibold text-brand-cyan-deep">
          Delete your account
        </Link>
      </p>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
