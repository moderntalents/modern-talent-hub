import "server-only";
import { hashToken, maskEmail, newToken } from "@/lib/consent";
import { isMailerConfigured, sendMail } from "@/lib/mailer";
import { getSiteUrl } from "@/lib/site";
import { CONTACT_EMAIL } from "@/lib/legal";
import { attempt, call, type Admin, type Result } from "@/lib/games/service";

/** The most emails about game calls one child's account can cause in a day. */
export const CALL_EMAIL_LIMIT = { max: 3, seconds: 86_400 } as const;
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Emails the parent or guardian on the child's account and asks whether the child may talk to other students while they
 * play. Playing itself needs no extra yes: there is no way to write to each other, only ready-made phrases.
 */
export const askGuardianAboutCalls = (admin: Admin, user: string): Promise<Result<{ sentTo: string }>> =>
  attempt("guardian email", async () => {
    if (!isMailerConfigured()) {
      console.error("[games] email isn't configured (SMTP_USER / SMTP_PASS missing)");
      throw new Error("games:We couldn't send the email to your parent or guardian right now. Please try again later.");
    }
    const { data: allowed, error } = await admin.rpc("hit_rate_limit", { p_key: `game-guardian:${user}`, p_max: CALL_EMAIL_LIMIT.max, p_window_seconds: CALL_EMAIL_LIMIT.seconds });
    if (error) throw new Error(error.message);
    if (allowed !== true) throw new Error("games:We have already sent several emails today. Please try again tomorrow.");
    const token = newToken();
    const hash = hashToken(token);
    const email = await call<string>(admin, "game_consent_start", { p_user: user, p_token_hash: hash });
    try {
      const { child } = await call<{ child: string }>(admin, "game_consent_view", { p_token_hash: hash });
      const link = `${getSiteUrl()}/guardian/games?token=${token}`;
      const ask = "plays Chess or Ludo with other students on Modern Talent Hub and would like to talk to them in voice or video calls while playing. Because they are under 18, we need your permission first.";
      const rest = `Please answer within 7 days, and keep this email: the same link lets you change your answer later. If you do nothing, they can still play, but without calls. Questions? Write to ${CONTACT_EMAIL}.`;
      await sendMail({
        to: email,
        subject: "Your permission is needed on Modern Talent Hub",
        text: `Hello,\n\n${child} ${ask}\n\nPlease read the details and choose here:\n${link}\n\n${rest}\n\nModern Talent Hub`,
        html:
          `<p>Hello,</p><p><strong>${escapeHtml(child)}</strong> ${escapeHtml(ask)}</p>` +
          `<p><a href="${link}" style="display:inline-block;padding:12px 20px;background:#00a6ed;color:#0b1b2b;border-radius:10px;font-weight:700;text-decoration:none">Read the details and decide</a></p>` +
          `<p style="font-size:13px;color:#555">Or copy this address into your browser:<br>${link}</p><p>${escapeHtml(rest)}</p><p>Modern Talent Hub</p>`,
      });
    } catch (err) {
      console.error("[games] sending the guardian email failed:", err instanceof Error ? err.message : err);
      await call(admin, "game_consent_cancel", { p_token_hash: hash });
      throw new Error("games:We couldn't send the email to your parent or guardian. Please try again in a little while.");
    }
    return { sentTo: maskEmail(email) };
  });
