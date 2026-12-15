import type { Metadata } from "next";
import Link from "next/link";
import { H2, LegalPage, P, UL } from "@/components/legal/LegalPage";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashToken } from "@/lib/consent";
import { CONTACT_EMAIL } from "@/lib/legal";
import { decideConsent } from "./actions";

export const metadata: Metadata = {
  title: "Parent or guardian permission — Modern Talent Hub",
  robots: { index: false, follow: false },
};

// The page a parent or guardian reaches from the email. Public — no login. Opening it only
// SHOWS the details; approving or declining needs a deliberate button press (see actions.ts).
export default async function GuardianConsentPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;

  const problem = (title: string, body: string) => (
    <LegalPage title={title}>
      <P>{body}</P>
    </LegalPage>
  );

  if (!token || token.length > 200) {
    return problem("This link isn't valid", "Please use the link in the email we sent you.");
  }

  const admin = createAdminClient();
  const { data: request } = await admin
    .from("guardian_consent_requests")
    .select("profile_id, guardian_email, expires_at, decided_at")
    .eq("token_hash", hashToken(token))
    .maybeSingle();

  if (!request) return problem("This link isn't valid", "Please use the newest email we sent you.");
  if (request.decided_at) return problem("Already answered", "This request has already been answered. Thank you.");
  if (new Date(request.expires_at) < new Date()) {
    return problem(
      "This link has expired",
      "Ask the young person to open Modern Talent Hub and choose “Send the email again”. Only the newest email works.",
    );
  }

  const [{ data: record }, { data: profile }] = await Promise.all([
    admin.from("age_records").select("consent_status, guardian_email").eq("profile_id", request.profile_id).maybeSingle(),
    admin.from("profiles").select("full_name").eq("id", request.profile_id).maybeSingle(),
  ]);
  if (
    !record ||
    record.consent_status !== "pending" ||
    record.guardian_email?.toLowerCase() !== request.guardian_email.toLowerCase()
  ) {
    return problem("This link isn't valid", "Please use the newest email we sent you.");
  }

  const name = profile?.full_name || "the young person";

  return (
    <LegalPage title="Parent or guardian permission">
      <P>
        <strong>{name}</strong> has asked to join Modern Talent Hub, a learning and talent platform for students, teachers
        and coaches in Kenya. Because they are under 18, we need your permission first. Please read this, then choose
        Approve or Decline at the bottom.
      </P>

      <H2>What we collect about them</H2>
      <UL>
        <li>Their name, email address, date of birth, grade or class and, if they choose, their school.</li>
        <li>For a child under 13 we do not ask for or keep a phone number.</li>
        <li>The activities and lessons they use, the assignments and files they upload, and the live classes they join.</li>
        <li>The messages they exchange with their teachers and coaches, and any PDF files attached to them.</li>
        <li>The marks and feedback their teachers give on their assignments.</li>
        <li>The progress notes, skill ratings and term assessment reports their coaches write about them.</li>
        <li>We show no advertising, we do not sell their information, and we do not track them for marketing.</li>
      </UL>

      <H2>Live classes</H2>
      <UL>
        <li>
          Teachers run live video classes through our video provider, Daily. When they join a class they first see a screen
          to check their camera and microphone. Their microphone starts off; their camera may be on when they join. They can
          turn either off at any time.
        </li>
        <li>We do not record live classes. Each live class has a group text chat.</li>
        <li>Teachers can see the names of the students in their classes and activities.</li>
      </UL>

      <H2>Messages with teachers</H2>
      <UL>
        <li>
          Once the account is approved, they can send and receive private messages — with an optional PDF attachment, such
          as homework — with their own teachers and coaches. This is part of the account; there is no separate setting for it.
        </li>
        <li>They cannot message other students. Each conversation is visible only to them and that teacher or coach.</li>
      </UL>

      <H2>Progress notes and term reports</H2>
      <UL>
        <li>Coaches can write these only for students enrolled in their activities.</li>
        <li>
          Your child can read their progress notes, and each term report once the coach publishes it. The coach who wrote
          them and our administrators can also read them. Other students and other coaches cannot.
        </li>
        <li>
          So that term reports can be filled in, coaches can see the school name of the students enrolled with them, and it
          appears on the report.
        </li>
      </UL>

      <H2>Your choices</H2>
      <UL>
        <li>
          You can ask us at any time to show you, correct or delete your child&apos;s information, or withdraw this
          permission, by emailing{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-brand-cyan-deep">
            {CONTACT_EMAIL}
          </a>
          .
        </li>
        <li>
          If you decline, the account cannot be used and is removed. Read our full{" "}
          <Link href="/privacy" className="font-semibold text-brand-cyan-deep">
            Privacy Policy
          </Link>
          .
        </li>
      </UL>

      <form action={decideConsent} className="mt-4 flex flex-col gap-3 sm:flex-row">
        <input type="hidden" name="token" value={token} />
        <button
          type="submit"
          name="decision"
          value="approved"
          className="min-h-12 flex-1 rounded-xl bg-brand-cyan px-5 text-sm font-bold text-ink hover:opacity-90"
        >
          I approve
        </button>
        <button
          type="submit"
          name="decision"
          value="declined"
          className="min-h-12 flex-1 rounded-xl border border-line bg-surface px-5 text-sm font-bold text-ink hover:bg-surface-2"
        >
          I decline
        </button>
      </form>
    </LegalPage>
  );
}
