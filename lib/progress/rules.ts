// Rules for student progress notes and term assessment reports.
//
// Pure functions and constants with no server imports, so the same code runs in the browser (quick
// feedback), on the server and in the tests. The database enforces every rule again: see
// supabase/migrations/0029_progress_and_term_reports.sql.

export type AchievementLevel = "beyond" | "meeting" | "approaching" | "below";

/** The official MTH Student Assessment Report Form's scale, in the form's order. */
export const LEVELS: readonly { id: AchievementLevel; label: string; short: string }[] = [
  { id: "beyond", label: "Beyond Expectation", short: "Beyond" },
  { id: "meeting", label: "Meeting Expectation", short: "Meeting" },
  { id: "approaching", label: "Approaching Expectation", short: "Approaching" },
  { id: "below", label: "Below Expectation", short: "Below" },
];

export const LEVEL_TONE: Record<AchievementLevel, "success" | "info" | "warning" | "danger"> = {
  beyond: "success",
  meeting: "info",
  approaching: "warning",
  below: "danger",
};

export const levelLabel = (id: string | null | undefined): string | null => LEVELS.find((l) => l.id === id)?.label ?? null;
export const isLevel = (value: unknown): value is AchievementLevel => LEVELS.some((l) => l.id === value);

export interface SkillRating {
  skill: string;
  level: AchievementLevel | null;
}

export const MAX_NOTE = 1000;
export const MAX_REMARKS = 2000;
export const MAX_SKILL = 60;
export const MAX_SKILLS = 12;
export const MAX_ACTIVITY_LEVEL = 60;
export const TERMS = [1, 2, 3] as const;

// "Areas of Achievement" printed on the official form. Only Karate has an approved list; for every other
// activity the coach types the areas (and their own last report for that activity is offered as a start).
const OFFICIAL_SKILLS: Record<string, readonly string[]> = {
  karate: ["Stance", "Power", "Punching", "Kicking", "Blocks"],
};
export const officialSkills = (activityType: string | null | undefined): readonly string[] =>
  OFFICIAL_SKILLS[(activityType ?? "").toLowerCase()] ?? [];

/** Today's date in Kenya, as YYYY-MM-DD. */
export function kenyaToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** The school term a date falls in: January–April, May–August, September–December. Only a starting choice. */
export function currentPeriod(now: Date = new Date()): { year: number; term: 1 | 2 | 3 } {
  const [year, month] = kenyaToday(now).split("-").map(Number);
  return { year, term: month <= 4 ? 1 : month <= 8 ? 2 : 3 };
}

export interface Period {
  year: number;
  term: number;
}
/** The address form of a term, e.g. "2026-3". */
export const periodSlug = (p: Period): string => `${p.year}-${p.term}`;
export const periodLabel = (p: Period): string => `Term ${p.term}, ${p.year}`;

/** Reads "2026-3"; null unless it is a term a report can be written for (this year or last year). */
export function parsePeriod(slug: string, now: Date = new Date()): Period | null {
  const m = /^(\d{4})-([123])$/.exec(slug);
  if (!m) return null;
  const year = Number(m[1]);
  const thisYear = currentPeriod(now).year;
  return year === thisYear || year === thisYear - 1 ? { year, term: Number(m[2]) } : null;
}

/** The terms offered to a coach, newest first. */
export function writablePeriods(now: Date = new Date()): Period[] {
  const { year } = currentPeriod(now);
  return [year, year - 1].flatMap((y) => [3, 2, 1].map((term) => ({ year: y, term })));
}

/** "15 Dec 2026" from a plain YYYY-MM-DD date, with no time-zone shift. */
export function formatDay(date: string): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(d);
}

/** Reads the ratings column back safely, whatever it holds. */
export function readRatings(value: unknown): SkillRating[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const { skill, level } = item as { skill?: unknown; level?: unknown };
    return typeof skill === "string" && skill ? [{ skill, level: isLevel(level) ? level : null }] : [];
  });
}

/** Why a report can't be published yet, or null when it can. */
export function publishProblem(ratings: readonly SkillRating[]): string | null {
  return ratings.length === 0 || ratings.some((r) => !r.level) ? FRIENDLY.incomplete : null;
}

// The database reports rule failures as "progress:<reason>". These are the words people see.
const FRIENDLY: Record<string, string> = {
  not_allowed: "You can only record progress for a student who is currently enrolled in your activity.",
  not_found: "That record couldn't be found. It may have been deleted.",
  note_empty: "Write a short note about the student's progress.",
  note_too_long: `A progress note can be at most ${MAX_NOTE} characters.`,
  bad_level: "Choose one of the four achievement levels.",
  bad_date: "Choose a date that isn't in the future and belongs to the chosen year.",
  bad_term: "Choose a term from this year or last year.",
  activity_level_too_long: `The activity level can be at most ${MAX_ACTIVITY_LEVEL} characters.`,
  remarks_too_long: `Remarks can be at most ${MAX_REMARKS} characters.`,
  bad_ratings: "The skill ratings couldn't be read. Please refresh the page and try again.",
  too_many_skills: `A report can have at most ${MAX_SKILLS} skill areas.`,
  skill_empty: "Give every skill area a name, or remove the empty one.",
  skill_too_long: `A skill area's name can be at most ${MAX_SKILL} characters.`,
  skill_repeated: "Two skill areas have the same name.",
  already_published: "This report is published. Reopen it first if you need to correct it.",
  incomplete: "Add at least one skill area and rate every one before publishing.",
};

const MISSING_OBJECT = new Set(["PGRST202", "PGRST205", "42883", "42P01"]);
/** True when migration 0029 hasn't been run on this database yet. */
export const isSetupMissing = (error: { code?: string } | null | undefined): boolean => !!error?.code && MISSING_OBJECT.has(error.code);
export const SETUP_MISSING_MESSAGE = "Progress and term reports aren't switched on yet. Please contact the administrator.";

export function friendlyProgressError(error: { code?: string; message: string } | null | undefined): string {
  if (isSetupMissing(error)) return SETUP_MISSING_MESSAGE;
  const reason = /progress:([a-z_]+)/.exec(error?.message ?? "")?.[1];
  return (reason && FRIENDLY[reason]) || "Something went wrong. Please try again.";
}
