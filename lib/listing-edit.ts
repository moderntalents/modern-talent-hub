// Checks what a coach sends when editing a lesson or an activity, published or not. Only the fields returned
// here are ever written, so an edit can't change the owner, the status or the activity's category.

import type { BillingCycle } from "@/lib/supabase/types";

type Checked<T> = { ok: true; values: T } | { ok: false; error: string };
const fail = (error: string) => ({ ok: false, error }) as const;

const text = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
};

const BILLING: readonly BillingCycle[] = ["month", "week", "lesson", "day", "one-time", "free"];

/** M-Pesa's limit for one payment (see validatePaymentAmount in lib/mpesa.ts). */
export const MAX_PRICE_KES = 250_000;

export interface LessonEdit {
  subject_id: string;
  title: string;
  description: string | null;
  /** Left out for live lessons, whose form has no video link. */
  video_url?: string | null;
}

export function checkLessonEdit(form: FormData): Checked<LessonEdit> {
  const subject_id = text(form, "subjectId");
  const title = text(form, "title");
  const videoUrl = text(form, "videoUrl");
  if (!subject_id) return fail("Choose a subject.");
  if (!title) return fail("Enter a lesson title.");
  if (videoUrl && !/^https?:\/\//i.test(videoUrl)) return fail("The video link must start with http:// or https://");
  return {
    ok: true,
    values: {
      subject_id,
      title,
      description: text(form, "description") || null,
      ...(form.has("videoUrl") ? { video_url: videoUrl || null } : {}),
    },
  };
}

export interface ActivityEdit {
  title: string;
  description: string | null;
  level: string | null;
  age_range: string | null;
  location: string | null;
  billing: BillingCycle;
  price: number;
}

export function checkActivityEdit(form: FormData): Checked<ActivityEdit> {
  const title = text(form, "title");
  const billing = BILLING.find((b) => b === text(form, "billing"));
  if (!title) return fail("Enter a title.");
  if (!billing) return fail("Choose a billing cycle.");

  let price = 0;
  if (billing !== "free") {
    const raw = text(form, "price");
    price = Number(raw);
    if (!/^\d+$/.test(raw) || price < 1) return fail("Enter the price in whole shillings, for example 2800.");
    if (price > MAX_PRICE_KES) return fail("The price can't be more than KSh 250,000, the M-Pesa limit for one payment.");
  }
  return {
    ok: true,
    values: {
      title,
      description: text(form, "description") || null,
      level: text(form, "level") || null,
      age_range: text(form, "ageRange") || null,
      location: text(form, "location") || null,
      billing,
      price,
    },
  };
}