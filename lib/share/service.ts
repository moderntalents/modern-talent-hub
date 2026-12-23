// What a visitor who is NOT logged in may see of a coach or an activity.
//
// This is the only place that decides it. It reads with the service role, so every column is named here on
// purpose: never "*", and never phone, email, payout, wallet, files, location, class times, lessons or
// anything about students. Rules (the same as the student directory, plus the coach check for activities):
//   * a coach is public only if approved, through the age check, and with something published;
//   * an activity is public only while published, and only if its coach is approved and through the age check.
// Everything else gives null, whatever the reason, so a link can't be used to find out what exists.
// It takes the client as a parameter so the tests can run it against a real Postgres.

import type { createAdminClient } from "@/lib/supabase/admin";
import { consentComplete } from "@/lib/account-setup";
import { activityLabel, avatarSrc } from "@/lib/directory/rules";
import { isUuid } from "@/lib/messages/rules";
import { hideContacts } from "@/lib/share/rules";

type Admin = ReturnType<typeof createAdminClient>;

export interface PublicPerson {
  id: string;
  name: string;
  avatarSrc: string | null;
  specialty: string | null;
}
export interface PublicCoach extends PublicPerson {
  role: "Coach" | "Teacher";
  bio: string | null;
  activities: { id: string; title: string; label: string; price: number; billing: string }[];
}
export interface PublicActivity {
  id: string;
  title: string;
  label: string;
  description: string | null;
  level: string | null;
  ageRange: string | null;
  price: number;
  billing: string;
  coach: PublicPerson;
}

const clean = (text: string | null | undefined): string | null => (text?.trim() ? hideContacts(text.trim()) : null);

/** A database problem is thrown, not shown as "not available": the page may well exist. */
function unwrap<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`[share] could not read ${what}: ${result.error.message}`);
  return result.data;
}

/** An approved teacher/coach who finished the age check, or null. */
async function readPerson(admin: Admin, id: string, supabaseUrl?: string): Promise<(PublicPerson & { bio: string | null }) | null> {
  const [profile, teacher, age] = await Promise.all([
    admin.from("profiles").select("id, full_name, avatar_url").eq("id", id).eq("role", "teacher").maybeSingle(),
    admin.from("teacher_profiles").select("approved, specialty, bio").eq("profile_id", id).maybeSingle(),
    admin.from("age_records").select("consent_status").eq("profile_id", id).maybeSingle(),
  ]);
  const p = unwrap(profile, "a coach");
  const t = unwrap(teacher, "a coach's details");
  const a = unwrap(age, "a coach's account setup");
  if (!p || t?.approved !== true || !consentComplete(a?.consent_status)) return null;
  return {
    id: p.id,
    name: hideContacts(p.full_name),
    avatarSrc: avatarSrc(p.avatar_url, p.id, supabaseUrl),
    specialty: clean(t.specialty),
    bio: clean(t.bio),
  };
}

export async function getPublicCoach(admin: Admin, coachId: unknown, supabaseUrl?: string): Promise<PublicCoach | null> {
  if (!isUuid(coachId)) return null;
  const person = await readPerson(admin, coachId, supabaseUrl);
  if (!person) return null;
  const [activityRows, lessonRows] = await Promise.all([
    admin
      .from("activities")
      .select("id, title, category, activity_type, price, billing")
      .eq("teacher_id", coachId)
      .eq("status", "published")
      .order("title"),
    // Only whether there is one: lessons themselves need a login.
    admin.from("lessons").select("id").eq("teacher_id", coachId).eq("status", "published").limit(1),
  ]);
  const activities = (unwrap(activityRows, "a coach's activities") ?? []).map((a) => ({
    id: a.id,
    title: hideContacts(a.title),
    label: activityLabel(a.category, a.activity_type),
    price: Number(a.price),
    billing: a.billing,
  }));
  if (activities.length === 0 && !unwrap(lessonRows, "a coach's lessons")?.length) return null;
  return { ...person, role: activities.length > 0 ? "Coach" : "Teacher", activities };
}

export async function getPublicActivity(admin: Admin, activityId: unknown, supabaseUrl?: string): Promise<PublicActivity | null> {
  if (!isUuid(activityId)) return null;
  const a = unwrap(
    await admin
      .from("activities")
      .select("id, teacher_id, title, category, activity_type, description, level, age_range, price, billing")
      .eq("id", activityId)
      .eq("status", "published")
      .maybeSingle(),
    "an activity",
  );
  if (!a) return null;
  const person = await readPerson(admin, a.teacher_id, supabaseUrl);
  if (!person) return null;
  return {
    id: a.id,
    title: hideContacts(a.title),
    label: activityLabel(a.category, a.activity_type),
    description: clean(a.description),
    level: clean(a.level),
    ageRange: clean(a.age_range),
    price: Number(a.price),
    billing: a.billing,
    coach: { id: person.id, name: person.name, avatarSrc: person.avatarSrc, specialty: person.specialty },
  };
}
