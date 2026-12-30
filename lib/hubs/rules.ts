// Hubs & Communities: the shapes, words and form checks the browser, the server and the tests share. Pure, no server
// imports. The database (supabase/migrations/0042_hubs_and_communities.sql) decides who may do what; these checks give a clear message sooner.

import { priceLabel } from "@/lib/constants";
import { MAX_PRICE_KES } from "@/lib/listing-edit";
import { fileExtension } from "@/lib/uploads";
import type { BillingCycle } from "@/lib/supabase/types";
import type { VideoStream } from "@/lib/video-streams";

export const HUB_BUCKET = "hub-files";

/** "shop" is one book or video for sale: a listing people buy instead of join. */
export type HubKind = "hub" | "community" | "shop";
export type Audience = "children" | "teenagers" | "adults" | "all" | "custom";
export type HubStatus = "draft" | "pending" | "published" | "closed" | "suspended";
export type MemberStatus =
  | "awaiting_guardian" | "awaiting_organiser" | "awaiting_payment" | "active" | "left" | "guardian_declined" | "declined" | "removed";
export type Discussion = "off" | "organiser" | "members";
export type MeetingMode = "online" | "in_person" | "both";

export const KIND_NAME: Record<HubKind, string> = { hub: "Hub", community: "Community", shop: "Book or video" };
export const HUB_KINDS = ["hub", "community", "shop"] as const satisfies readonly HubKind[];
/** The word for one listing in the middle of a sentence. */
export const KIND_NOUN: Record<HubKind, string> = { hub: "hub", community: "community", shop: "item" };

export interface HubCategory {
  id: string;
  kind: HubKind;
  name: string;
  icon: string;
  min_age: number;
  requirements: string | null;
  driving: boolean;
  /** Handed over or sent by the seller, not a file. */
  physical: boolean;
  active: boolean;
  used: number;
}

export interface HubCard {
  id: string;
  kind: HubKind;
  title: string;
  summary: string;
  status: HubStatus;
  category: string;
  category_id: string;
  icon: string;
  driving: boolean;
  physical: boolean;
  audience: Audience;
  min_age: number;
  max_age: number | null;
  price: number;
  billing: BillingCycle;
  meeting_mode: MeetingMode;
  area: string | null;
  schedule: string | null;
  join_mode: "open" | "approval";
  cover_path: string | null;
  /** A short-lived link the server adds. */
  cover_url?: string | null;
  capacity: number | null;
  members: number;
  organiser: { id: string; by_mth: boolean; name: string; avatar_url: string | null; specialty: string | null };
}

export interface HubDetails extends HubCard {
  description: string | null;
  outline: string | null;
  discussion: Discussion;
  /** The category's requirements and the hub's own, together. */
  requirements: string | null;
}

export interface HubSession {
  id: string;
  title: string;
  starts_at: string;
  duration_minutes: number;
  place: string | null;
  meeting_url: string | null;
  notes: string | null;
  live: { id: string; status: "scheduled" | "live" | "ended"; scheduled_at: string; duration_minutes: number; started_at: string | null } | null;
}
export interface HubMaterial {
  id: string;
  title: string;
  storage_path: string | null;
  file_type: string | null;
  file_size: number | null;
  /** A web link, or a short-lived link to the file. */
  url: string | null;
  /** An uploaded video that has several qualities. The server adds it. */
  stream?: VideoStream;
}
export interface HubPost {
  id: string;
  body: string;
  at: string;
  author: string;
  mine: boolean;
  by_organiser: boolean;
  hidden: "reported" | "removed" | null;
}
interface Inside {
  sessions: HubSession[];
  materials: HubMaterial[];
  posts: HubPost[];
}

/** A hub as a student sees it. The private part is there only with access. */
export interface HubView extends HubDetails, Partial<Inside> {
  not_for_your_age?: undefined;
  access: boolean;
  open: boolean;
  member_status: MemberStatus | null;
  under_18: boolean;
  full: boolean;
  /** What this buyer wrote about where to get a physical item. */
  delivery: string | null;
  expired: boolean | null;
  paid_until: string | null;
  open_payment: { id: string; status: string } | null;
  guardian_emailed: boolean;
}
export interface HubWrongAge {
  not_for_your_age: true;
  title: string;
  kind: HubKind;
  min_age: number;
  max_age: number | null;
}
export type MyHub = HubCard & { member_status: MemberStatus; access: boolean };

export interface HubPerson {
  id: string;
  name: string;
  status: MemberStatus;
  at: string;
  under_18: boolean;
  paid_up: boolean;
  /** Set when the organiser may write to this person first: an adult who is in. */
  /** For a physical item that is paid for: the buyer's name, phone and place. */
  delivery: string | null;
}
export interface HubManageView extends HubDetails, Inside {
  own_requirements: string | null;
  own_min_age: number;
  review_note: string | null;
  approved: boolean;
  is_admin: boolean;
  awaiting_guardian: number;
  people: HubPerson[];
  events: { at: string; action: string; detail: string | null; who: string }[] | null;
}

export interface AdminHub extends HubCard {
  review_note: string | null;
  description: string | null;
  requirements: string | null;
  was_approved: boolean;
  waiting_since: string;
}
export interface HubReport {
  id: string;
  hub_id: string;
  hub: string;
  reason: ReportReason;
  details: string | null;
  at: string;
  reporter: string;
  post: string | null;
  post_author: string | null;
}

export type PublicHub = Omit<HubDetails, "schedule" | "area" | "members" | "capacity" | "status" | "category_id" | "discussion" | "join_mode">;

export const REPORT_REASONS = {
  safety: "Someone may not be safe",
  bullying: "Bullying or hurtful words",
  inappropriate: "Not suitable",
  spam: "Spam or advertising",
  money: "Asking for money or personal details",
  not_received: "I paid but it hasn't come",
  copyright: "It copies someone else's work",
  other: "Something else",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;

export const AUDIENCES: { value: Audience; label: string }[] = [
  { value: "children", label: "Children (4–12)" },
  { value: "teenagers", label: "Teenagers (13–17)" },
  { value: "adults", label: "Adults (18 and over)" },
  { value: "all", label: "All ages" },
  { value: "custom", label: "A specific age range" },
];

export const HUB_BILLING: { value: BillingCycle; label: string }[] = [
  { value: "free", label: "Free" },
  { value: "one-time", label: "One-time payment" },
  { value: "week", label: "Per week" },
  { value: "month", label: "Per month" },
  { value: "term", label: "Per term" },
];

export const MEETING_LABEL: Record<MeetingMode, string> = { online: "Online", in_person: "In person", both: "Online and in person" };

export const STATUS_LABEL: Record<HubStatus, { text: string; tone: "info" | "success" | "warning" | "danger" }> = {
  draft: { text: "Draft", tone: "info" },
  pending: { text: "Waiting for approval", tone: "warning" },
  published: { text: "Open", tone: "success" },
  closed: { text: "Closed to new people", tone: "warning" },
  suspended: { text: "Suspended", tone: "danger" },
};

export const MEMBER_LABEL: Record<MemberStatus, { text: string; tone: "info" | "success" | "warning" | "danger" }> = {
  awaiting_guardian: { text: "Waiting for parent or guardian", tone: "warning" },
  awaiting_organiser: { text: "Waiting for the organiser", tone: "warning" },
  awaiting_payment: { text: "Waiting for payment", tone: "warning" },
  active: { text: "Member", tone: "success" },
  left: { text: "Left", tone: "info" },
  guardian_declined: { text: "Parent or guardian said no", tone: "danger" },
  declined: { text: "Not accepted", tone: "danger" },
  removed: { text: "Removed", tone: "danger" },
};

/** "Ages 13–17", "Ages 18 and over", "All ages". */
export function agesLabel(h: { min_age: number; max_age: number | null }): string {
  if (h.max_age === null) return h.min_age === 0 ? "All ages" : `Ages ${h.min_age} and over`;
  if (h.min_age === 0) return `Up to age ${h.max_age}`;
  return h.min_age === h.max_age ? `Age ${h.min_age}` : `Ages ${h.min_age}–${h.max_age}`;
}
export const hubPrice = (h: { price: number; billing: string }) => priceLabel(Number(h.price), h.billing);
/** Adults and under-18s could be together, so the page reminds everyone of the safety rules. */
export const isMixedAges = (h: { min_age: number; max_age: number | null }) => h.min_age < 18 && (h.max_age === null || h.max_age >= 18);

/** What an administrator checks before approving: price, ages, joining, places and where it meets. */
export function reviewFacts(h: HubCard & { discussion: Discussion }): [string, string][] {
  const places = h.capacity === null ? "No limit" : String(h.capacity);
  if (h.kind === "shop") return [
    ["Price", hubPrice(h)],
    ["Suitable for", agesLabel(h)],
    ["Who can buy", "Adults only"],
    ["Copies", h.capacity === null ? places : `${places} (${h.members} sold)`],
    ["How buyers get it", h.physical ? "Collection or delivery by the seller" : "It opens in the app"],
    ...(h.area ? [["Area", h.area] as [string, string]] : []),
  ];
  return [
    ["Price", hubPrice(h)],
    ["Who it's for", agesLabel(h)],
    ["How people join", `${h.join_mode === "open" ? "At once" : "The organiser accepts each person"}${h.min_age < 18 ? "; under-18s need a parent or guardian's yes first" : ""}`],
    ["Places", h.capacity === null ? places : `${places} (${h.members} taken)`],
    ["Where it meets", MEETING_LABEL[h.meeting_mode] + (h.area ? `: ${h.area}` : h.meeting_mode === "online" ? "" : " (no area given)")],
    ["Usual times", h.schedule ?? "Not given"],
    ["Group discussion", { off: "None", organiser: "Only the organiser writes", members: "Members can write" }[h.discussion]],
  ];
}

/** Words that may mean this belongs in School Subjects, or is a driving course outside its category. For the administrator to look at. */
export function reviewWarnings(h: { title: string; summary: string; description: string | null; driving: boolean; min_age: number; max_age: number | null; kind?: HubKind }): string[] {
  if (h.kind === "shop") return ["Open the files and check that they fit the ages, and that the seller could really have made them or may sell them."];
  const text = `${h.title} ${h.summary} ${h.description ?? ""}`;
  const out: string[] = [];
  if (!h.driving && /\b(driv(e|er|ers|ing)|learner'?s?\s+licen[cs]e|pdl|motor\s?(bike|cycle)s?|boda)\b/i.test(text)) {
    out.push("It mentions driving but isn't in Driving Instruction, so the 18-and-over rule isn't applied.");
  }
  if (/\b(cbc|kcse|kcpe|kpsea|kjsea|igcse|tuition|homework|grade\s*\d+|form\s*[1-4]|mathematics|maths|kiswahili|chemistry|physics|biology)\b/i.test(text)) {
    out.push("It may be school tuition, which belongs in School Subjects.");
  }
  if (isMixedAges(h)) out.push("Adults and under-18s can both join.");
  return out;
}

type Checked<T> = { ok: true; values: T } | { ok: false; error: string };
const fail = (error: string) => ({ ok: false, error }) as const;
const text = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
};
const pick = <T extends string>(value: string, allowed: readonly T[]): T | null => allowed.find((a) => a === value) ?? null;
/** A whole number, null when left empty, or "bad". */
function whole(raw: string): number | null | "bad" {
  if (!raw) return null;
  return /^\d{1,7}$/.test(raw) ? Number(raw) : "bad";
}

export interface HubInput {
  category_id: string;
  title: string;
  summary: string;
  description: string;
  outline: string;
  audience: Audience;
  min_age: number | null;
  max_age: number | null;
  requirements: string;
  join_mode: "open" | "approval";
  capacity: number | null;
  discussion: Discussion;
  meeting_mode: MeetingMode;
  area: string;
  schedule: string;
  price: number;
  billing: BillingCycle;
  /** "yes" when the seller confirmed that the work is theirs to sell. */
  rights: string;
}

export function checkHub(form: FormData): Checked<HubInput> {
  const shop = text(form, "kind") === "shop";
  const category_id = text(form, "categoryId");
  const title = text(form, "title");
  const summary = text(form, "summary");
  if (!category_id) return fail("Choose a category.");
  if (title.length < 3 || title.length > 120) return fail("Enter a title of 3 to 120 characters.");
  if (summary.length < 10 || summary.length > 200) return fail("Write a short summary of 10 to 200 characters.");
  for (const [name, label, max] of [["description", "description", 5000], ["outline", shop ? "part about what the buyer gets" : "programme", 5000], ["requirements", "requirements", 1000], ["area", "area", 120], ["schedule", "usual days and times", 300]] as const) {
    if (text(form, name).length > max) return fail(`Please shorten the ${label} to ${max.toLocaleString("en")} characters.`);
  }

  const audience = pick(text(form, "audience"), AUDIENCES.map((a) => a.value));
  if (!audience) return fail("Choose who it is for.");
  const min = whole(text(form, "minAge"));
  const max = whole(text(form, "maxAge"));
  if (audience === "custom") {
    if (min === null || min === "bad" || min > 99) return fail("Enter the youngest age, for example 10.");
    if (max === "bad" || (max !== null && (max < min || max > 110))) return fail("The oldest age can't be below the youngest. Leave it empty for no limit.");
  }

  const capacity = whole(text(form, "capacity"));
  if (capacity === "bad" || (capacity !== null && (capacity < (shop ? 1 : 2) || capacity > 5000))) return fail(shop ? "The number of copies must be between 1 and 5,000. Leave it empty for no limit." : "The most people must be between 2 and 5,000. Leave it empty for no limit.");
  const join_mode = shop ? "open" : pick(text(form, "joinMode"), ["open", "approval"] as const);
  const discussion = shop ? "off" : pick(text(form, "discussion"), ["off", "organiser", "members"] as const);
  const meeting_mode = shop ? "online" : pick(text(form, "meetingMode"), ["online", "in_person", "both"] as const);
  if (!join_mode || !discussion || !meeting_mode) return fail("Please answer every question.");

  const billing = pick(text(form, "billing"), HUB_BILLING.map((b) => b.value));
  if (!billing) return fail("Choose free or how people pay.");
  const price = billing === "free" ? 0 : whole(text(form, "price"));
  if (price === null || price === "bad" || (billing !== "free" && price < 1)) return fail("Enter the price in whole shillings, for example 1500.");
  if (price > MAX_PRICE_KES) return fail("The price can't be more than KSh 250,000, the M-Pesa limit for one payment.");

  return {
    ok: true,
    values: {
      category_id, title, summary, audience, join_mode, discussion, meeting_mode, capacity, price, billing,
      min_age: audience === "custom" ? (min as number) : null,
      max_age: audience === "custom" ? (max as number | null) : null,
      description: text(form, "description"),
      outline: text(form, "outline"),
      requirements: text(form, "requirements"),
      area: text(form, "area"),
      schedule: text(form, "schedule"),
      rights: text(form, "rights"),
    },
  };
}

export interface SessionInput {
  title: string;
  starts_at: string;
  duration_minutes: number;
  place: string;
  meeting_url: string;
  notes: string;
  /** Held in the app's own live class, as lessons and activities are. */
  live: boolean;
}
export function checkSession(form: FormData): Checked<SessionInput> {
  const title = text(form, "title");
  const at = Date.parse(text(form, "startsAt"));
  const minutes = whole(text(form, "duration"));
  const meeting_url = text(form, "meetingUrl");
  if (title.length < 2 || title.length > 120) return fail("Enter a title for the session.");
  if (Number.isNaN(at)) return fail("Choose the date and time.");
  if (minutes === null || minutes === "bad" || minutes < 10 || minutes > 1440) return fail("Enter how long it lasts, in minutes (10 or more).");
  if (meeting_url && (!isWebLink(meeting_url) || !/^https:/i.test(meeting_url))) return fail("The meeting link must start with https://");
  if (text(form, "place").length > 300 || text(form, "notes").length > 1000) return fail("Please shorten the place or the notes.");
  const live = text(form, "live") === "yes";
  if (live && minutes > 240) return fail("A live class can last up to 240 minutes.");
  return { ok: true, values: { live, title, starts_at: new Date(at).toISOString(), duration_minutes: minutes, meeting_url: meeting_url.replace(/^https:/i, "https:"), place: text(form, "place"), notes: text(form, "notes") } };
}

export function isWebLink(value: string): boolean {
  if (value.length > 500) return false;
  try {
    return ["http:", "https:"].includes(new URL(value).protocol) && !/\s/.test(value);
  } catch {
    return false;
  }
}

export const MAX_COVER_BYTES = 3 * 1024 * 1024;
export function coverProblem(file: { name: string; size: number }): string | null {
  if (!["jpg", "jpeg", "png", "webp"].includes(fileExtension(file.name))) return "Choose a JPG, PNG or WebP picture.";
  return file.size > MAX_COVER_BYTES ? "The picture must be under 3 MB." : null;
}

/** The part after "hubs:", which is written for the person. Anything else is a fault, and says nothing about itself. */
export function friendlyHubError(message: string): string {
  const own = /hubs:([^\n]+)/.exec(message)?.[1];
  return own ?? "Something went wrong. Please try again.";
}
