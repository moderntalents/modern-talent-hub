import "server-only";
import { hashToken, maskEmail, newToken } from "@/lib/consent";
import { isMailerConfigured, sendMail } from "@/lib/mailer";
import { getSiteUrl } from "@/lib/site";
import { CONTACT_EMAIL } from "@/lib/legal";
import { attempt, call, type Admin, type Result } from "@/lib/hubs/service";

/** The most emails one child's account can cause in a day, whatever they cancel and ask for again. */
export const GUARDIAN_EMAIL_LIMIT = { max: 5, seconds: 86_400 } as const;

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Emails the parent or guardian on the child's account and asks about ONE hub or community. The account's own approval
 * (lib/consent.ts) stays as it is; this is one more yes on top, because a hub brings a child together with new people.
 */
export const askGuardian = (admin: Admin, user: string, hub: string): Promise<Result<{ sentTo: string }>> =>
  attempt("guardian email", async () => {
    if (!isMailerConfigured()) {
      console.error("[hubs] email isn't configured (SMTP_USER / SMTP_PASS missing)");
      throw new Error("hubs:We couldn't send the email to your parent or guardian right now. Please try again later.");
    }
    // Before anything else, so that an earlier link the parent still has goes on working. The database has its own limit,
    // but it counts the requests that still exist, and cancelling deletes them. This counts every email.
    const { data: allowed, error } = await admin.rpc("hit_rate_limit", { p_key: `hub-guardian:${user}`, p_max: GUARDIAN_EMAIL_LIMIT.max, p_window_seconds: GUARDIAN_EMAIL_LIMIT.seconds });
    if (error) throw new Error(error.message);
    if (allowed !== true) throw new Error("hubs:We have already sent several emails today. Please try again tomorrow.");
    const token = newToken();
    const hash = hashToken(token);
    const email = await call<string>(admin, "hub_consent_start", { p_user: user, p_hub: hub, p_token_hash: hash });
    try {
      const seen = await call<{ child: string; hub: { title: string; kind: string } }>(admin, "hub_consent_view", { p_token_hash: hash });
      const link = `${getSiteUrl()}/guardian/hub?token=${token}`;
      const ask = `would like to join the ${seen.hub.kind} "${seen.hub.title}" on Modern Talent Hub. Because they are under 18, we need your permission first.`;
      const rest = `The link works for 7 days. If you do nothing, they can't join. Questions? Write to ${CONTACT_EMAIL}.`;
      await sendMail({
        to: email,
        subject: "Your permission is needed on Modern Talent Hub",
        text: `Hello,\n\n${seen.child} ${ask}\n\nPlease read the details and choose Approve or Decline here:\n${link}\n\n${rest}\n\nModern Talent Hub`,
        html:
          `<p>Hello,</p><p><strong>${escapeHtml(seen.child)}</strong> ${escapeHtml(ask)}</p>` +
          `<p><a href="${link}" style="display:inline-block;padding:12px 20px;background:#00a6ed;color:#0b1b2b;border-radius:10px;font-weight:700;text-decoration:none">Read the details and decide</a></p>` +
          `<p style="font-size:13px;color:#555">Or copy this address into your browser:<br>${link}</p><p>${escapeHtml(rest)}</p><p>Modern Talent Hub</p>`,
      });
    } catch (err) {
      console.error("[hubs] sending the guardian email failed:", err instanceof Error ? err.message : err);
      await call(admin, "hub_consent_cancel", { p_token_hash: hash });
      throw new Error("hubs:We couldn't send the email to your parent or guardian. Please try again in a little while.");
    }
    return { sentTo: maskEmail(email) };
  });
