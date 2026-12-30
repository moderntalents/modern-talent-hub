// The server side of Hubs & Communities.
//
// Every function assumes the CALLER has been identified from their login (lib/hubs/actions.ts and the pages): a person's
// id is never taken from the browser. Who may see or do what is decided in the database (0042). It takes the
// service-role client as a parameter so the tests can run the same code against a real Postgres.

import type { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/messages/rules";
import type { ActiveEnrolment } from "@/lib/active-enrolments";
import { isCurrent } from "@/lib/enrolment";
import { hideContacts, hideLinks } from "@/lib/share/rules";
import { isVideoFile } from "@/lib/uploads";
import { getVideoStreams, removeVideoStreams } from "@/lib/video-streams";
import { avatarSrc } from "@/lib/directory/rules";
import {
  HUB_BUCKET, friendlyHubError,
  type AdminHub, type HubCard, type HubCategory, type HubInput, type HubKind, type HubManageView, type HubReport, type HubView, type HubWrongAge,
  type MyHub, type PublicHub, type SessionInput,
} from "@/lib/hubs/rules";

export type Admin = ReturnType<typeof createAdminClient>;
export type Result<T extends object = object> = ({ ok: true } & T) | { ok: false; message: string };

/** Thrown when migration 0042 has not been run. */
export class HubsNotSetUp extends Error {}

export async function call<T>(admin: Admin, fn: string, args: Record<string, unknown>): Promise<T> {
  // These functions all return JSON, described by the types in rules.ts rather than in the generated types.
  const client = admin as unknown as { rpc(fn: string, args: object): PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }> };
  const { data, error } = await client.rpc(fn, args);
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") throw new HubsNotSetUp("migration 0042 has not been run");
    throw new Error(error.message);
  }
  return data as T;
}

/** Runs a change; anything the database refuses comes back as a message for the person. */
export async function attempt<T extends object>(step: string, run: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, ...(await run()) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!message.includes("hubs:")) console.error(`[hubs] ${step} failed:`, message);
    return { ok: false, message: friendlyHubError(message) };
  }
}

const HOUR = 60 * 60;
/** Short-lived links to private files. A file that can't be linked is left without one. */
async function signedUrls(admin: Admin, paths: (string | null | undefined)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(paths.filter((p): p is string => !!p))];
  if (wanted.length === 0) return new Map();
  const { data, error } = await admin.storage.from(HUB_BUCKET).createSignedUrls(wanted, HOUR);
  if (error) console.error("[hubs] could not make file links:", error.message);
  return new Map((data ?? []).flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl]] : [])));
}

/** Adds cover pictures and organisers' photos to cards. */
async function dress<T extends Pick<HubCard, "cover_path" | "organiser">>(admin: Admin, cards: T[]): Promise<T[]> {
  const urls = await signedUrls(admin, cards.map((c) => c.cover_path));
  return cards.map((c) => ({
    ...c,
    cover_url: c.cover_path ? (urls.get(c.cover_path) ?? null) : null,
    organiser: { ...c.organiser, avatar_url: avatarSrc(c.organiser.avatar_url, c.organiser.id, process.env.NEXT_PUBLIC_SUPABASE_URL) },
  }));
}

/** The uploaded videos among these files, by storage path. */
export const hubVideos = (materials: { storage_path: string | null; file_type: string | null }[]): string[] =>
  materials.flatMap((m) => (m.storage_path && isVideoFile(m.file_type, m.storage_path) ? [m.storage_path] : []));

async function dressInside<T extends HubView | HubManageView>(admin: Admin, hub: T): Promise<T> {
  const [card] = await dress(admin, [hub]);
  if (!hub.materials) return card;
  const [urls, streams] = await Promise.all([signedUrls(admin, hub.materials.map((m) => m.storage_path)), getVideoStreams(HUB_BUCKET, hubVideos(hub.materials))]);
  return { ...card, materials: hub.materials.map((m) => (m.storage_path ? { ...m, url: urls.get(m.storage_path) ?? null, stream: streams.get(m.storage_path) } : m)) };
}

// ---- Reading --------------------------------------------------------------------------------------------

export const listCategories = (admin: Admin, actor: string) => call<HubCategory[]>(admin, "hub_category_list", { p_actor: actor });

export async function browseHubs(admin: Admin, user: string, filter: { kind?: HubKind | null; category?: string | null; search?: string }) {
  return dress(admin, await call<HubCard[]>(admin, "hub_browse", {
    p_user: user, p_kind: filter.kind ?? null, p_category: filter.category ?? null, p_search: filter.search?.slice(0, 80) ?? null,
  }));
}
export const myHubs = async (admin: Admin, user: string) => dress(admin, await call<MyHub[]>(admin, "hub_mine", { p_user: user }));

export async function viewHub(admin: Admin, user: string, hub: string): Promise<HubView | HubWrongAge | null> {
  if (!isUuid(hub)) return null;
  const view = await call<HubView | HubWrongAge | null>(admin, "hub_view", { p_user: user, p_hub: hub });
  return !view || view.not_for_your_age ? view : dressInside(admin, view);
}

export const listManaged = async (admin: Admin, actor: string) =>
  dress(admin, await call<(HubCard & { waiting: number })[]>(admin, "hub_manage_list", { p_actor: actor }));

export async function manageHub(admin: Admin, actor: string, hub: string): Promise<HubManageView | null> {
  if (!isUuid(hub)) return null;
  const view = await call<HubManageView | null>(admin, "hub_manage_view", { p_actor: actor, p_hub: hub });
  return view && dressInside(admin, view);
}

export const adminOverview = (admin: Admin, actor: string) => call<{ hubs: AdminHub[]; reports: HubReport[] }>(admin, "hub_admin_overview", { p_actor: actor });

/**
 * What someone who is NOT logged in may see. The database leaves out times, places, files, messages and members;
 * phone numbers, emails and links typed into the text are hidden here, as on the other shared pages.
 */
export async function getPublicHub(admin: Admin, hub: unknown): Promise<PublicHub | null> {
  if (!isUuid(hub)) return null;
  const found = await call<PublicHub | null>(admin, "hub_public", { p_hub: hub });
  if (!found) return null;
  const clean = (t: string | null) => (t?.trim() ? hideContacts(hideLinks(t.trim())) : null);
  const [h] = await dress(admin, [found]);
  return {
    ...h,
    title: clean(h.title)!, summary: clean(h.summary)!, description: clean(h.description), outline: clean(h.outline), requirements: clean(h.requirements),
    organiser: { ...h.organiser, name: hideContacts(h.organiser.name), specialty: clean(h.organiser.specialty) },
  };
}

/** One live class of a hub, for someone who is in it. Null for everyone else. */
export async function hubLiveClass(admin: Admin, user: string, session: string) {
  if (!isUuid(session)) return null;
  const { data } = await admin.from("live_sessions").select("*").eq("id", session).eq("kind", "hub").maybeSingle();
  return data?.hub_id && (await call<boolean>(admin, "hub_has_access", { p_user: user, p_hub: data.hub_id })) === true ? data : null;
}

/** Titles for lists of enrolments, whatever the hub's status. */
export async function hubTitles(admin: Admin, ids: string[]): Promise<Map<string, { title: string; kind: HubKind }>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await admin.from("hubs").select("id, title, kind").in("id", ids);
  if (error) console.error("[hubs] could not read titles:", error.message);
  return new Map((data ?? []).map((h) => [h.id, { title: h.title, kind: h.kind }]));
}

/** What this person has paid for here, for the student dashboard. Any problem gives an empty list: the dashboard matters more. */
export async function getActiveHubs(admin: Admin, student: string): Promise<ActiveEnrolment[]> {
  try {
    const { data, error } = await admin.from("subscriptions").select("id, hub_id, status, current_period_end").eq("student_id", student).eq("status", "active");
    if (error) return []; // before 0042 there is no hub_id
    const mine = (data ?? []).flatMap((s) => (s.hub_id ? [{ ...s, hub_id: s.hub_id }] : []));
    const titles = await hubTitles(admin, mine.map((s) => s.hub_id));
    return mine.map((s) => ({
      id: s.id, title: titles.get(s.hub_id)?.title ?? "Hubs & Communities", href: `/student/hubs/${s.hub_id}`,
      note: isCurrent(s) ? null : "The time you paid for has ended. Tap to see it.",
    }));
  } catch (err) {
    console.error("[hubs] could not list what is paid for:", err instanceof Error ? err.message : err);
    return [];
  }
}

// ---- Organising ------------------------------------------------------------------------------------------

export const saveHub = (admin: Admin, actor: string, hub: string | null, values: HubInput) =>
  attempt("save", () => call<{ id: string; back_for_approval: boolean }>(admin, "hub_save", { p_actor: actor, p_hub: hub, p: values }));

export const saveSession = (admin: Admin, actor: string, hub: string, session: string | null, values: SessionInput) =>
  attempt("save session", async () => (await call(admin, "hub_save_session", { p_actor: actor, p_hub: hub, p_session: session, p: values }), {}));

async function removeFiles(admin: Admin, paths: (string | null)[]) {
  const wanted = paths.filter((p): p is string => !!p);
  if (wanted.length === 0) return;
  await removeVideoStreams(HUB_BUCKET, wanted);
  const { error } = await admin.storage.from(HUB_BUCKET).remove(wanted);
  // Nobody can open a file without a link from us, so one left behind isn't worth failing for.
  if (error) console.error("[hubs] some files could not be removed:", error.message);
}

/** A one-time link the organiser's browser uploads one file to. */
export const startUpload = (admin: Admin, actor: string, hub: string, fileName: string) =>
  attempt("upload", async () => {
    if ((await call<boolean>(admin, "hub_can_manage", { p_user: actor, p_hub: hub })) !== true) throw new Error("hubs:This page isn't available.");
    const path = `${hub}/${crypto.randomUUID()}-${fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80)}`;
    const { data, error } = await admin.storage.from(HUB_BUCKET).createSignedUploadUrl(path);
    if (error || !data) throw new Error(error?.message ?? "no upload link");
    return { path, token: data.token };
  });

/** The real size of an uploaded file: what the browser says about it is not trusted. */
export async function uploadedSize(admin: Admin, hub: string, path: string): Promise<number | null> {
  const [folder, name, ...rest] = path.split("/");
  if (folder !== hub || !name || rest.length > 0) return null;
  const { data, error } = await admin.storage.from(HUB_BUCKET).list(folder, { search: name, limit: 1 });
  if (error) throw new Error(error.message);
  const size = data?.find((f) => f.name === name)?.metadata?.size;
  return typeof size === "number" ? size : null;
}

export const addMaterial = (admin: Admin, actor: string, hub: string, values: { title: string; storage_path?: string; file_type?: string; file_size?: number; url?: string }) =>
  attempt("add material", async () => {
    try {
      await call(admin, "hub_add_material", { p_actor: actor, p_hub: hub, p: values });
    } catch (err) {
      await removeFiles(admin, [values.storage_path ?? null]);
      throw err;
    }
    return {};
  });

export const deleteMaterial = (admin: Admin, actor: string, hub: string, material: string) =>
  attempt("delete material", async () => {
    await removeFiles(admin, [await call<string | null>(admin, "hub_delete_material", { p_actor: actor, p_hub: hub, p_material: material })]);
    return {};
  });

export const setCover = (admin: Admin, actor: string, hub: string, path: string | null) =>
  attempt("set picture", async () => {
    await removeFiles(admin, [await call<string | null>(admin, "hub_set_cover", { p_actor: actor, p_hub: hub, p_path: path })]);
    return {};
  });

export { removeFiles as removeHubFiles };

/** Used when an account is closed: takes the person, and any hubs of theirs, out of the section. */
export async function removeUserHubs(admin: Admin, user: string): Promise<void> {
  let paths: string[];
  try {
    paths = await call<string[]>(admin, "hub_remove_user", { p_user: user });
  } catch (err) {
    if (err instanceof HubsNotSetUp) return;
    throw err;
  }
  for (let i = 0; i < paths.length; i += 100) await removeFiles(admin, paths.slice(i, i + 100));
}

// ---- Members ------------------------------------------------------------------------------------------------

/** Phone numbers and emails are taken out before a message is kept: contact stays inside the group. Links stay. */
export const writePost = (admin: Admin, user: string, hub: string, body: string) =>
  attempt("write message", async () => {
    const text = hideContacts(body.trim());
    if (!text) throw new Error("hubs:Write a message first.");
    if (text.length > 2000) throw new Error("hubs:Please keep it under 2,000 characters.");
    await call(admin, "hub_write_post", { p_user: user, p_hub: hub, p_body: text });
    return {};
  });
