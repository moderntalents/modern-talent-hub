import type { Metadata } from "next";
import { H2, LegalPage, P, UL } from "@/components/legal/LegalPage";
import { hashToken } from "@/lib/consent";
import { call } from "@/lib/games/service";
import { CONTACT_EMAIL } from "@/lib/legal";
import { createAdminClient } from "@/lib/supabase/admin";
import { decideGameCalls } from "./actions";

export const metadata: Metadata = { title: "Parent or guardian permission — Modern Talent Hub", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const ANSWERS: Record<string, [string, string]> = {
  video: ["Saved: voice and video calls", "Your child may use voice and video calls while playing with other students."],
  audio: ["Saved: voice calls only", "Your child may use voice calls while playing with other students. Their camera stays off."],
  declined: ["Saved: no calls", "Your child can play Chess and Ludo, but can't join calls. Nothing else about their account has changed."],
  used: ["There is a newer answer", "You answered a newer email about this. Please use the link in that one."],
  expired: ["This link has expired", "Ask the young person to open Games in Modern Talent Hub and send the email again. Only the newest email works."],
  invalid: ["This link isn't valid", "Please use the newest email we sent you."],
  error: ["Something went wrong", `We couldn't record your answer. Please try the link in the email again, or write to ${CONTACT_EMAIL}.`],
};

export default async function GuardianGamesPage({ searchParams }: { searchParams: Promise<{ token?: string | string[]; r?: string | string[] }> }) {
  const { token, r } = await searchParams;
  const asked: { state: string; child?: string; answer?: string | null } =
    typeof r === "string" && Object.hasOwn(ANSWERS, r) ? { state: r }
      : typeof token === "string" && token && token.length <= 200 ? await call(createAdminClient(), "game_consent_view", { p_token_hash: hashToken(token) })
        : { state: "invalid" };
  if (asked.state !== "open") {
    const [title, body] = ANSWERS[asked.state] ?? ANSWERS.error;
    return (
      <LegalPage title={title}>
        <P>{body}</P>
        {["video", "audio", "declined"].includes(asked.state) && <P>You can change your answer at any time: open the link in the email again. Please keep that email. You can also write to {CONTACT_EMAIL}.</P>}
      </LegalPage>
    );
  }
  const button = "min-h-12 flex-1 rounded-xl px-5 text-sm font-bold text-ink";
  return (
    <LegalPage title="Parent or guardian permission">
      <P>
        <strong>{asked.child}</strong> plays Chess or Ludo with other students on Modern Talent Hub, and would like to talk to them in calls while playing. Because they are under 18, we need your permission first.
      </P>
      {asked.answer && <P><strong>Your answer now: {{ video: "voice and video calls", audio: "voice calls only", declined: "no calls" }[asked.answer]}.</strong> You can change it below.</P>}
      <H2>Good to know</H2>
      <UL>
        <li>Everything in Games is free. There is nothing to buy.</li>
        <li>Your child meets only students who were given a private link to the same room, and only other under-18s. Adults can&apos;t join their rooms.</li>
        <li>A call is always your child&apos;s choice. The microphone and camera stay off until they press the button and their device asks.</li>
        <li>Other players see your child&apos;s first name only. They can&apos;t write to each other: there are only ready-made phrases such as “Good move!”.</li>
        <li><strong>We don&apos;t listen to or record calls</strong>, so we can&apos;t check afterwards what was said. Your child can leave a call, and report or block a player, at any time.</li>
        <li>Calls go straight from one device to the other. This means the other player&apos;s device can technically see your internet address (IP address), which can show the rough area and internet company, but not your home address. To set up the call, both devices also contact a public connection helper run by Cloudflare or Google, which sees the same address.</li>
        <li>Calls use internet data. A video call uses more than a voice call.</li>
      </UL>
      <form action={decideGameCalls} className="mt-4 flex flex-col gap-3 sm:flex-row">
        <input type="hidden" name="token" value={typeof token === "string" ? token : ""} />
        <button type="submit" name="decision" value="audio" className={`${button} bg-brand-cyan hover:opacity-90`}>Allow voice calls only</button>
        <button type="submit" name="decision" value="video" className={`${button} bg-brand-cyan hover:opacity-90`}>Allow voice and video calls</button>
        <button type="submit" name="decision" value="declined" className={`${button} border border-line bg-surface hover:bg-surface-2`}>No calls</button>
      </form>
    </LegalPage>
  );
}
