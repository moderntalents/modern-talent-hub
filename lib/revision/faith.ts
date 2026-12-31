// In PP1 and PP2, Christian and Islamic questions share one subject, "Religious Education Activities". A grown-up chooses
// one, and the app then shows only that one. The choice stays on the phone: it is never saved with the child's account.

export type Faith = "cre" | "ire";
export const FAITHS: { id: Faith; name: string; short: string; icon: string }[] = [
  { id: "cre", name: "Christian Religious Education", short: "CRE", icon: "⛪" },
  { id: "ire", name: "Islamic Religious Education", short: "IRE", icon: "🕌" },
];
export const FAITH_COOKIE = "mth_revision_faith";
export const isFaith = (v: unknown): v is Faith => FAITHS.some((f) => f.id === v);

export const isReligious = (subject: string | null | undefined): boolean => /religious/i.test(subject ?? "");

/** Which faith a topic belongs to: its strand begins with "CRE: " or "IRE: ". Null when it doesn't say, and then it isn't shown. */
export const faithOf = (strand: string): Faith | null => FAITHS.find((f) => strand.startsWith(`${f.short}: `))?.id ?? null;

/** The topics a small child may see: everything else, and religious topics of the chosen faith only. */
export const topicsFor = <T extends { subject: string; strand: string }>(topics: T[], faith: Faith | null): T[] =>
  topics.filter((t) => !isReligious(t.subject) || (faith !== null && faithOf(t.strand) === faith));
