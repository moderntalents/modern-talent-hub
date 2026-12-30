import type { Metadata } from "next";
import { HubAbout } from "@/components/hubs/HubAbout";
import { H2, LegalPage, P, UL } from "@/components/legal/LegalPage";
import { hashToken } from "@/lib/consent";
import { isMixedAges, type HubDetails } from "@/lib/hubs/rules";
import { call } from "@/lib/hubs/service";
import { CONTACT_EMAIL } from "@/lib/legal";
import { createAdminClient } from "@/lib/supabase/admin";
import { decideHubConsent } from "./actions";

export const metadata: Metadata = { title: "Parent or guardian permission — Modern Talent Hub", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Asked = { state: "open"; child: string; hub: HubDetails } | { state: "used" | "expired" | "invalid" };

const PROBLEMS = {
  used: ["Already answered", "This request has already been answered. Thank you."],
  expired: ["This link has expired", "Ask the young person to open the page in Modern Talent Hub and send the email again. Only the newest email works."],
  invalid: ["This link isn't valid", "Please use the newest email we sent you."],
} as const;

export default async function GuardianHubPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  const asked: Asked =
    typeof token === "string" && token && token.length <= 200
      ? await call<Asked>(createAdminClient(), "hub_consent_view", { p_token_hash: hashToken(token) })
      : { state: "invalid" };
  if (asked.state !== "open") {
    const [title, body] = PROBLEMS[asked.state];
    return (
      <LegalPage title={title}>
        <P>{body}</P>
      </LegalPage>
    );
  }
  const { child, hub } = asked;
  const discussion = { off: "There is no group discussion.", organiser: "Only the organiser writes in the group; members read.", members: "Members can write in the group discussion. Everyone in the group reads it, and other members see only your child's first name." }[hub.discussion];

  return (
    <LegalPage title="Parent or guardian permission">
      <P>
        <strong>{child}</strong> would like to join this {hub.kind} on Modern Talent Hub. Because they are under 18, we need your permission first. Please read about it, then choose at the bottom.
      </P>
      <HubAbout hub={{ ...hub, cover_url: null }} heading="h2" />
      <H2>Good to know</H2>
      <UL>
        <li>It is run by {hub.organiser.name}. An administrator checked it before it was listed.</li>
        {isMixedAges(hub) && <li><strong>Adults and under-18s can both join this one.</strong></li>}
        <li>{discussion}</li>
        <li>The organiser sees your child&apos;s name and that they are under 18, never their contact details, date of birth or school.</li>
        <li>Your child can write privately to the organiser, who can then answer, as with any coach on Modern Talent Hub. The organiser can&apos;t write first, and members can&apos;t send each other private messages.</li>
        {hub.meeting_mode !== "online" && <li><strong>It meets in person.</strong> Please check the place and who will be there, and go with your child where you can.</li>}
        {hub.price > 0 && <li>It has a price. Your child pays, or you do, only after you agree. Nothing is taken automatically.</li>}
        <li>
          You can change your mind at any time: write to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-brand-cyan-deep">{CONTACT_EMAIL}</a>{" "}
          and we will take your child out.
        </li>
      </UL>
      <form action={decideHubConsent} className="mt-4 flex flex-col gap-3 sm:flex-row">
        <input type="hidden" name="token" value={token} />
        <button type="submit" name="decision" value="approved" className="min-h-12 flex-1 rounded-xl bg-brand-cyan px-5 text-sm font-bold text-ink hover:opacity-90">
          I approve
        </button>
        <button type="submit" name="decision" value="declined" className="min-h-12 flex-1 rounded-xl border border-line bg-surface px-5 text-sm font-bold text-ink hover:bg-surface-2">
          I decline
        </button>
      </form>
    </LegalPage>
  );
}
