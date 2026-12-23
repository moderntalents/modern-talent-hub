import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { RETURN_COOKIE, readReturnCookie } from "@/lib/share/rules";
import { createClient } from "@/lib/supabase/server";

// Supabase redirects here after a Google OAuth sign-in with a `code` to
// exchange for a session. The trg_on_auth_user_created trigger
// (supabase/migrations/0001_init.sql) auto-creates the profiles row for a
// brand-new user, defaulting role to 'student' since Google doesn't supply
// the teacher-specific fields (specialty/bio) the signup form collects.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const errorDescription = searchParams.get("error_description");
  // The shared coach or activity page they were on before Google, if any (checked: see sharedPath).
  const cookieStore = await cookies();
  const returnTo = readReturnCookie(cookieStore.get(RETURN_COOKIE)?.value);
  const nextParam = returnTo ? `&next=${encodeURIComponent(returnTo)}` : "";

  if (errorDescription) {
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(errorDescription)}${nextParam}`);
  }

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent("Missing authorization code.")}${nextParam}`);
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      console.error("[auth/callback] exchangeCodeForSession failed:", error.message);
      return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(error.message)}${nextParam}`);
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.redirect(`${origin}/login`);
    }

    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();

    if (returnTo) cookieStore.delete(RETURN_COOKIE);
    return NextResponse.redirect(`${origin}${returnTo ?? `/${profile?.role ?? "student"}`}`);
  } catch (err) {
    // createClient() throws if Supabase env vars are missing on this
    // deployment — surface that as a login-page error instead of a raw 500.
    console.error("[auth/callback] unexpected error:", err instanceof Error ? err.message : err);
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent("Something went wrong completing sign-in. Please try again.")}${nextParam}`,
    );
  }
}
