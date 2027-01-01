// Words, types and limits for the School Revision & Practice Centre.
//
// Pure functions and constants with no server imports, so the same code runs in the browser, on the server and
// in the tests. The database enforces every rule again: see supabase/migrations/0038_revision_centre.sql.

import { SENIOR_PATHWAYS } from "@/lib/education";
import type { Figure } from "@/lib/revision/figures";

export type QuestionKind = "multiple_choice" | "true_false" | "fill_blank" | "short_answer" | "long_answer";
export type Difficulty = "easy" | "intermediate" | "advanced";
export type Origin = "ai" | "teacher" | "official";
export type QuestionStatus = "in_review" | "approved" | "rejected" | "retired";
export type Outcome = "correct" | "partial" | "incorrect" | "unanswered";
export type Mode = "quick" | "topic" | "random" | "timed" | "exam" | "weak" | "assessment";
export type AssessmentKind = "topic_test" | "practice_paper" | "mock_exam" | "past_paper";
export type TopicLevel = "mastered" | "learning" | "revise";

export const KINDS: readonly { id: QuestionKind; label: string }[] = [
  { id: "multiple_choice", label: "Multiple choice" },
  { id: "true_false", label: "True or false" },
  { id: "fill_blank", label: "Fill in the blank" },
  { id: "short_answer", label: "Short answer" },
  { id: "long_answer", label: "Long answer" },
];
export const DIFFICULTIES: readonly { id: Difficulty; label: string }[] = [
  { id: "easy", label: "Easy" },
  { id: "intermediate", label: "Intermediate" },
  { id: "advanced", label: "Advanced" },
];
export const ASSESSMENT_KINDS: readonly { id: AssessmentKind; label: string }[] = [
  { id: "topic_test", label: "Topic test" },
  { id: "practice_paper", label: "Practice paper" },
  { id: "mock_exam", label: "Mock exam" },
  { id: "past_paper", label: "Official past paper" },
];
export const STATUSES: readonly { id: QuestionStatus; label: string; tone: "info" | "success" | "warning" | "danger" }[] = [
  { id: "in_review", label: "Waiting for approval", tone: "warning" },
  { id: "approved", label: "Approved", tone: "success" },
  { id: "rejected", label: "Rejected", tone: "danger" },
  { id: "retired", label: "Retired", tone: "info" },
];
/** Why the automatic check left a question for a person. The first group is found by lib/revision/auto.ts, the rest by the database. */
export const AUTO_REASONS = {
  incomplete: "Something is missing or unfinished.",
  options: "Two of the answers are the same, or not exactly one is marked correct.",
  layout: "A maths sign ($) is missing its partner.",
  flagged: "It has a link, contact details or a word that may not suit children.",
  picture: "It has an uploaded picture, which only a person can check.",
  missing_picture: "It speaks of a picture or table, but has none.",
  wrong_answer: "The sum doesn't match the answer marked correct.",
  marking: "Its own good answer doesn't get full marks, or copying the question earns marks.",
  official: "It is an official question, so a person must check the permission.",
  not_checked: "It was written by AI and has not had a second check of its facts.",
  ai_doubt: "The second AI check found a problem.",
  person_decided: "A person turned it down, stopped it or sent it back before.",
  duplicate: "The same question is already in the bank.",
  similar: "It is very much like another question.",
} as const;
export type AutoReason = keyof typeof AUTO_REASONS;
const labelIn = (list: readonly { id: string; label: string }[], id: string) => list.find((x) => x.id === id)?.label ?? "";
export const kindLabel = (id: string) => labelIn(KINDS, id);
export const difficultyLabel = (id: string) => labelIn(DIFFICULTIES, id);
export const assessmentLabel = (id: string) => labelIn(ASSESSMENT_KINDS, id);

/** Said beside every question, so practice questions are never mistaken for official ones. */
export const ORIGIN_LABEL: Record<Origin, string> = {
  ai: "Original practice question",
  teacher: "Original practice question (written by a teacher)",
  official: "Official examination question",
};
/** The same for people reviewing: here an AI question may not have been checked yet. */
export const ORIGIN_SHORT: Record<Origin, string> = { ai: "AI-written", teacher: "Teacher-written", official: "Official" };

export const TOPIC_LEVEL: Record<TopicLevel, { label: string; tone: "success" | "info" | "warning" }> = {
  mastered: { label: "Mastered", tone: "success" },
  learning: { label: "Getting there", tone: "info" },
  revise: { label: "Needs revision", tone: "warning" },
};

export const MAX_ANSWER = 5000;
export const MINUTES_PER_QUESTION = 1.5;
export const EXAM = { questions: 30, minutes: 60 } as const;

export interface Option {
  id: string;
  text: string;
}
/** What a student may see while a test is running. */
export interface QuestionView {
  kind: QuestionKind;
  difficulty: Difficulty;
  prompt: string;
  figure: Figure | null;
  origin: Origin;
  source: string | null;
  topic: string;
  subject: string;
  options: Option[] | null;
}
export interface MarkingPoint {
  text: string;
  keywords: string[];
  marks: number;
}
export interface AnswerKey {
  option: string | null;
  accepted: string[];
  points: MarkingPoint[];
  model_answer: string | null;
  explanation: string;
  common_mistake: string | null;
}
export type Response = { option: string } | { text: string } | null;

export interface AttemptItem {
  position: number;
  marks: number;
  question: QuestionView;
  response: Response;
  // Only once the test is submitted:
  id?: string;
  answer_key?: AnswerKey;
  outcome?: Outcome;
  marks_awarded?: number;
  feedback?: string | null;
  needs_review?: boolean;
  marked_by_teacher?: boolean;
}
export interface Attempt {
  id: string;
  mode: Mode;
  title: string;
  grade_code: string;
  subject_id: string | null;
  topic_id: string | null;
  status: "in_progress" | "marking" | "submitted";
  started_at: string;
  deadline_at: string | null;
  submitted_at: string | null;
  auto_submitted: boolean;
  seconds_taken: number | null;
  question_count: number;
  total_marks: number;
  marks_obtained: number | null;
  correct_count: number | null;
  partial_count: number | null;
  incorrect_count: number | null;
  unanswered_count: number | null;
  review_count: number;
  now: string;
  items: AttemptItem[];
}

/** A question as it is written and stored, with its answers. Only for people who manage questions. */
export interface QuestionData {
  kind: QuestionKind;
  difficulty: Difficulty;
  prompt: string;
  figure?: Figure | null;
  explanation: string;
  common_mistake?: string | null;
  marks: number;
  exam_style?: boolean;
  origin?: Origin;
  source_note?: string | null;
  options?: { text: string; correct: boolean }[];
  accepted?: string[];
  points?: MarkingPoint[];
  model_answer?: string | null;
}
export interface AiCheck {
  ok: boolean;
  answer_correct: boolean;
  curriculum_fit: boolean;
  difficulty_fit: boolean;
  note: string;
}
export interface ManagedQuestion extends QuestionData {
  id: string;
  version: number;
  topic_id: string;
  topic: string;
  subject_id: string;
  subject: string;
  grade_code: string;
  origin: Origin;
  status: QuestionStatus;
  ai_check: AiCheck | null;
  review_note: string | null;
  created_by: string | null;
  /** The automatic check's result for this version; missing before migration 0040. */
  auto?: { result: "approved" | "held"; reasons: AutoReason[] } | null;
  history?: { action: string; at: string; by: string | null; note: string | null }[];
}

export interface CatalogueSubject {
  id: string;
  name: string;
  color: string;
  pathway: string | null;
  topics: number;
  questions: number;
}
/** Which students a Senior School Mathematics subject is for. */
export const mathsFor = (name: string) => (name === "Core Mathematics" ? "For the STEM pathway" : name === "Essential Mathematics" ? "For Social Sciences, and Arts & Sports" : null);

/** Senior School subjects under their pathway, in the usual order. One without a pathway comes last. Empty groups are left out. */
export function byPathway<T extends { pathway: string | null }>(subjects: T[]): { name: string; subjects: T[] }[] {
  const known = SENIOR_PATHWAYS.map((p) => ({ name: p.code === "core" ? "Core subjects" : p.name, subjects: subjects.filter((s) => s.pathway === p.code) }));
  const other = subjects.filter((s) => !SENIOR_PATHWAYS.some((p) => p.code === s.pathway));
  return [...known, { name: "Other subjects", subjects: other }].filter((g) => g.subjects.length > 0);
}

export interface TopicRow {
  id: string;
  name: string;
  subject_id: string;
  subject: string;
  strand: string;
  sub_strand: string;
  questions: number;
  outcomes: string[];
  percent: number | null;
  level: TopicLevel | null;
}
export interface ManagedTopic {
  id: string;
  name: string;
  subject_id: string;
  subject: string;
  grade_code: string;
  strand: string;
  sub_strand: string;
  outcomes: string[];
  approved: number;
  waiting: number;
}
export interface Paper {
  id: string;
  title: string;
  kind: AssessmentKind;
  subject: string;
  minutes: number | null;
  instructions: string | null;
  permission: string | null;
  questions: number;
  marks: number;
}
/** A paper a teacher or administrator has set for this student. */
export interface SetPaper {
  id: string;
  title: string;
  subject: string;
  minutes: number | null;
  questions: number;
  marks: number;
  due_at: string | null;
  set_by: string | null;
  done_at: string | null;
  late: boolean;
  attempt_id: string | null;
  open_id: string | null;
}
export interface ResultRow {
  id: string;
  title: string;
  mode: Mode;
  submitted_at: string;
  total_marks: number;
  marks_obtained: number;
  review_count: number;
}
export interface StudentProgress {
  tests: number;
  average: number | null;
  questions: number;
  subjects: { id: string; name: string; color: string; percent: number; topics: number; mastered: number }[];
  topics: { id: string; name: string; subject: string; grade: string; percent: number; level: TopicLevel; answered: number }[];
  recent: ResultRow[];
}
export interface MyProgress extends StudentProgress {
  unfinished: { id: string; title: string; started_at: string; question_count: number; answered: number; expired: boolean | null }[];
}

/** The end of a chosen day in Kenya, as a time. Null for no date; undefined if it isn't a date. */
export function endOfDay(date: string | null | undefined): string | null | undefined {
  if (!date) return null;
  const time = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T23:59:59+03:00`) : null;
  return time && !Number.isNaN(time.getTime()) ? time.toISOString() : undefined;
}

export const percentOf = (got: number | null, total: number): number => (total > 0 ? Math.round((100 * Number(got ?? 0)) / total) : 0);
/** 7 -> "7", 7.50 -> "7.5" */
export const markText = (n: number | null | undefined): string => String(Number(n ?? 0));

export function durationText(seconds: number | null): string {
  const s = Math.max(0, Math.round(seconds ?? 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return [h ? `${h} h` : "", m ? `${m} min` : "", !h && (s % 60 || !m) ? `${s % 60} s` : ""].filter(Boolean).join(" ");
}

export function encouragement(percent: number): { title: string; text: string } {
  if (percent >= 80) return { title: "Vizuri sana! Excellent work! 🌟", text: "You understand this well. Try a harder level or a new topic next." };
  if (percent >= 60) return { title: "Good work! 👏", text: "You are nearly there. Read the explanations for the ones you missed, then practise again." };
  if (percent >= 40) return { title: "Good effort. Keep going! 💪", text: "You already know some of this. The explanations below show what to work on next." };
  return { title: "Every try helps you learn 🌱", text: "Read each explanation slowly, then use Practise Again. Many students improve on the next try." };
}

/** For PP1 and PP2: a star for each right answer and one for finishing, kind words, and something to do together. */
export function littleResult(correct: number, total: number, subject: string | null | undefined): { stars: number; title: string; tip: string } {
  const title = correct === total ? "Wow! You got them all!" : correct * 2 >= total ? "Well done!" : "Good try! Let's play again.";
  const tip = /math/i.test(subject ?? "") ? "Count things together today: spoons, steps or mangoes. Let your child touch each one as you count."
    : /language/i.test(subject ?? "") ? "Point at things at home and say their names slowly together. Listen for the first sound of each word."
      : /environment/i.test(subject ?? "") ? "Talk about what you see around the home. Ask your child, \"What is it for?\""
        : /creative/i.test(subject ?? "") ? "Sing a song together, clap to it and move like an animal. Look for something red, blue or green at home."
          : /religious/i.test(subject ?? "") ? "Talk about one kind thing you can do for someone today, and do it together."
            : "Ask your child to tell you about one picture they liked.";
  return { stars: correct + 1, title, tip };
}

const MESSAGES: Record<string, string> = {
  not_allowed: "You don't have permission to do that.",
  not_teacher: "Only an approved teacher can be given question access.",
  not_found: "We couldn't find that. It may have been removed.",
  admin_only: "Only an administrator can do that. AI-written and official questions need an administrator's approval.",
  one_at_a_time: "Questions written by AI and official questions are approved one at a time, after reading each one.",
  own_question: "Someone else needs to approve a question you wrote.",
  changed: "Someone changed this question while you were looking at it. Reload the page and check it again.",
  duplicate: "That question is already in the bank for this subject and grade.",
  topic_names: "Please fill in the strand, sub-strand and topic.",
  topic_missing: "Please choose a topic.",
  grade_mismatch: "That subject isn't taught in that grade.",
  bad_question: "Some of the question's details are missing or wrong. Please check them.",
  option_count: "Multiple choice needs four answers; true or false needs two.",
  one_correct: "Mark exactly one answer as correct.",
  option_text: "Every answer needs its own, different wording.",
  no_answer: "Add at least one answer that counts as correct.",
  marking_points: "Each marking point needs wording, keywords and at least 1 mark.",
  marks_total: "The marks for the marking points must add up to the question's marks.",
  permission_needed: "Say which official paper this is and what permission MTH has to use it.",
  no_questions: "There are no approved questions for this choice yet. Please try another topic or level.",
  unapproved_questions: "Choose approved questions from the same subject and grade.",
  bad_mode: "That test can't be started. Please choose again.",
  bad_answer: "That answer couldn't be saved. Please try again.",
  bad_marks: "The marks must be between 0 and the marks for the question.",
  admin_marks: "Only an administrator can change the marks of a multiple-choice or true/false answer.",
  not_your_student: "You can only choose students who are enrolled with you now.",
  no_students: "Please choose at least one student.",
  bad_date: "Please choose a date that has not passed.",
  already_submitted: "This test has already been submitted.",
  time_up: "Time is up. Your saved answers are being submitted.",
  not_closed: "We couldn't finish marking. Please try again.",
  ai_limit: "This month's limit for AI-written questions has been reached.",
};
export const reasonOf = (message: string): string | null => /revision:([a-z_]+)/.exec(message)?.[1] ?? null;
export function friendlyRevisionError(message: string): string {
  return MESSAGES[reasonOf(message) ?? ""] ?? "Something went wrong. Please try again.";
}
/** True when migration 0038 hasn't been run on this database yet. */
export function isRevisionMissing(error: { code?: string; message: string }): boolean {
  return error.code === "PGRST202" || error.code === "PGRST205" || error.code === "42883" || error.code === "42P01";
}

/**
 * The computer marks a written answer by looking for key words, so it can be wrong either way. Until a teacher has
 * marked it, its marks are first marks, and the student is asked to compare it with the good answer.
 */
export const hasFirstMarks = (item: Pick<AttemptItem, "question" | "response" | "marked_by_teacher" | "needs_review">) =>
  !item.marked_by_teacher && (item.needs_review === true || ((item.question.kind === "short_answer" || item.question.kind === "long_answer") && !!item.response && "text" in item.response && item.response.text.trim() !== ""));
