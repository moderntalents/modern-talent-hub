// Content model constants — kept in one place and mirrored by the database
// (see supabase/migrations/0001_init.sql and supabase/seed.sql).

export const REVENUE_SPLIT = {
  teacherPct: 70,
  platformPct: 30,
} as const;

// Global switch (boolean) in platform_settings. Off/missing = no one can pay, and priced activities can't be joined.
export const PAYMENTS_ENABLED_KEY = "payments_enabled";

export const CBC_SUBJECTS = [
  "Mathematics",
  "English",
  "Kiswahili",
  "Science & Technology",
  "Social Studies",
  "Christian Religious Education",
  "Agriculture",
  "Creative Arts",
] as const;

export type ActivityCategoryId = "sports" | "martial" | "performing" | "creative";

export interface ActivityCategory {
  id: ActivityCategoryId;
  name: string;
  color: "cyan" | "red" | "orange" | "blue";
  activities: { id: string; name: string; subTypes?: string[] }[];
}

// The full co-curricular marketplace offered through Modern Talent Hub.
export const ACTIVITY_CATEGORIES: ActivityCategory[] = [
  {
    id: "sports",
    name: "Sports",
    color: "cyan",
    activities: [
      { id: "skating", name: "Skating" },
      { id: "football", name: "Football" },
      { id: "archery", name: "Archery" },
      { id: "rugby", name: "Rugby" },
      { id: "tennis", name: "Tennis" },
      { id: "athletics", name: "Athletics" },
      { id: "swimming", name: "Swimming" },
    ],
  },
  {
    id: "martial",
    name: "Martial Arts",
    color: "red",
    activities: [
      { id: "karate", name: "Karate" },
      { id: "kenpo", name: "Kenpo" },
      { id: "taekwondo", name: "Taekwondo" },
      { id: "judo", name: "Judo" },
      { id: "kungfu", name: "Kung Fu" },
      { id: "kickboxing", name: "Kickboxing" },
      { id: "othermartial", name: "Other Martial Arts" },
    ],
  },
  {
    id: "performing",
    name: "Performing Arts & Music",
    color: "orange",
    activities: [
      { id: "ballet", name: "Ballet" },
      { id: "moderndance", name: "Modern Dance" },
      { id: "gymnastics", name: "Gymnastics" },
      { id: "music", name: "Music", subTypes: ["Piano", "Guitar", "Drums", "Violin"] },
    ],
  },
  {
    id: "creative",
    name: "Creative, Tech & Mind Games",
    color: "blue",
    activities: [
      { id: "coding", name: "Coding" },
      { id: "robotics", name: "Robotics" },
      { id: "artcraft", name: "Art & Craft" },
      { id: "chess", name: "Chess" },
    ],
  },
];

export const BILLING_LABELS: Record<string, string> = {
  month: "/month",
  term: "/term",
  week: "/week",
  lesson: "/lesson",
  day: "/day",
  "one-time": " one-time",
  free: "",
};

/** What a teacher can choose for a lesson. "Free" has no price. */
export const LESSON_BILLING_OPTIONS = [
  { value: "lesson", label: "Per lesson" },
  { value: "month", label: "Per month" },
  { value: "term", label: "Per term" },
  { value: "one-time", label: "One-time payment" },
  { value: "free", label: "Free" },
] as const;

/** "KSh 500/month", or "Free". */
export function priceLabel(price: number, billing: string): string {
  return price > 0 ? `${formatKes(price)}${BILLING_LABELS[billing] ?? ""}` : "Free";
}

export function formatKes(amount: number): string {
  return "KSh " + Math.round(amount).toLocaleString("en-KE");
}
