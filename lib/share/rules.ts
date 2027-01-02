// Sharing links for coach profiles, activities and lessons: addresses, the way back after login, and tidying text
// that will be public. Pure functions, so the browser, the server, proxy.ts and the tests all use the same code.

import { isUuid } from "@/lib/messages/rules";

/** Addresses use the record's id, never its name, so renaming a coach, an activity or a lesson can't break a shared link. */
export const coachPath = (id: string) => `/coach/${id}`;
export const activityPath = (id: string) => `/activity/${id}`;
export const lessonPath = (id: string) => `/lesson/${id}`;
export const hubPath = (id: string) => `/hub/${id}`;
/** A private invitation to a game room: the "id" is the link's secret (lib/games/service.ts). */
export const gamePath = (token: string) => `/game/${token}`;

/**
 * Where to go back to after login: ONLY a shared coach, activity, lesson or hub page, a game invitation, or null. Anything else (another
 * site, another part of the app, extra text) is refused, so a crafted login link can't send anyone elsewhere.
 */
export function sharedPath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const match = /^\/(coach|activity|lesson|hub|game)\/([0-9a-f-]{36})$/i.exec(raw);
  return match && isUuid(match[2]) ? `/${match[1].toLowerCase()}/${match[2].toLowerCase()}` : null;
}

/** "/login" → "/login?next=/activity/…" when there is a shared page to come back to. */
export function withNext(page: string, next: unknown): string {
  const path = sharedPath(next);
  return path ? `${page}?next=${encodeURIComponent(path)}` : page;
}

// Google sign-in leaves the site and comes back to a fixed address, so the shared page is kept in a short-lived
// cookie meanwhile. It holds nothing but that public address, and is checked with sharedPath() when read.
export const RETURN_COOKIE = "mth-return";
export const RETURN_COOKIE_SECONDS = 30 * 60;

export function readReturnCookie(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return sharedPath(decodeURIComponent(value));
  } catch {
    return null;
  }
}

export const CONTACT_HIDDEN = "(contact hidden)";
const EMAIL = /[^\s@<>(),;:]+@[^\s@<>(),;:]+\.[^\s@<>(),;:]+/g;
// Kenyan (07…, 01…, 254…) and international (+…, 00…) numbers, with or without spaces, dots or dashes.
const PHONE = /(?:(?:\+|\b00)\d{1,3}|\b254|\b0)(?:[\s().-]*\d){8,12}/g;

/** Coaches write their own bio and descriptions. Phone numbers and emails typed there are not shown to visitors. */
export function hideContacts(text: string): string {
  return text.replace(EMAIL, CONTACT_HIDDEN).replace(PHONE, CONTACT_HIDDEN);
}

export const LINK_HIDDEN = "(link hidden)";
// https://…, www.…, and addresses typed without either, such as youtu.be/abc.
const LINK = /\b(?:https?:\/\/|www\.)\S+|\b(?:[a-z0-9-]+\.)+[a-z]{2,}\/\S*/gi;

/** A lesson's video needs a login, so a link typed into its title or description isn't shown to visitors either. */
export function hideLinks(text: string): string {
  return text.replace(LINK, LINK_HIDDEN);
}

/** One tidy line for a link preview, cut at a word. */
export function previewText(text: string, max = 160): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
