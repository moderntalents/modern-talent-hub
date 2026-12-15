// The one-time notice on the student and coach home pages: progress notes and term reports are now part of
// the service, and the Privacy Policy has been updated.
//
// The wording is fixed and the same for everyone. It must never carry a name, a note, a rating or anything
// else about a student. Each statement here matches app/privacy/page.tsx and migration 0029.

export type NoticeRole = "student" | "teacher";

export interface NoticeText {
  title: string;
  paragraphs: readonly string[];
}

export const PROGRESS_NOTICE: Record<NoticeRole, NoticeText> = {
  student: {
    title: "New: progress notes and term reports",
    paragraphs: [
      "Your coaches can now write progress notes and term assessment reports about your activities. You can read your notes, and each report once your coach publishes it, in My Progress.",
      "Only you, the coach who wrote them and Modern Talent Hub administrators can read them in the app. Other students and other coaches cannot.",
      "We have updated our Privacy Policy to explain this. If you are under 18, please show this to your parent or guardian.",
    ],
  },
  teacher: {
    title: "New: progress notes and term reports",
    paragraphs: [
      "You can now write progress notes and term assessment reports for students enrolled in your activities. Open Progress to start.",
      "A student can read a progress note as soon as you save it, and a report once you publish it. Administrators can read both. Please keep what you write fair, accurate and respectful.",
      "We have updated our Privacy Policy to explain this.",
    ],
  },
};

const COOKIE_PREFIX = "mth_progress_notice_";
/** How long this device remembers that the notice was closed. */
export const NOTICE_COOKIE_DAYS = 180;

/** One cookie per account, so family members who share a phone each see the notice. Holds no personal details. */
export const noticeCookieName = (userId: string): string => COOKIE_PREFIX + userId.slice(0, 8);

export const noticeCookie = (name: string): string =>
  `${name}=closed; Path=/; Max-Age=${NOTICE_COOKIE_DAYS * 24 * 60 * 60}; SameSite=Lax; Secure`;
