"use server";

// Everything a browser can ask Hubs & Communities to change. Who is asking comes from the login; the database decides
// whether they may. Problems are returned, not thrown, because production hides thrown server-action errors.

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/messages/rules";
import { after } from "next/server";
import { isVideoFile, validateUpload } from "@/lib/uploads";
import { prepareVideoStreams } from "@/lib/video-streams";
import { HUB_BUCKET, REPORT_REASONS, checkHub, checkSession, coverProblem, isWebLink } from "@/lib/hubs/rules";
import { askGuardian } from "@/lib/hubs/consent";
import {
  addMaterial, attempt, call, deleteMaterial, removeHubFiles, saveHub, saveSession, setCover, startUpload, uploadedSize, writePost,
  type Admin, type Result,
} from "@/lib/hubs/service";

const no = (message: string) => ({ ok: false, message }) as const;

/** Runs one change as the signed-in person, then refreshes the section's pages. */
async function asMe<T extends object>(ids: unknown[], run: (admin: Admin, me: string) => Promise<Result<T>>): Promise<Result<T>> {
  if (!ids.every(isUuid)) return no("This page isn't available.");
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return no("Please sign in again.");
    const result = await run(createAdminClient(), user.id);
    if (result.ok) for (const area of ["student", "teacher", "admin"]) revalidatePath(`/${area}/hubs`, "layout");
    return result;
  } catch (err) {
    console.error("[hubs] action failed:", err instanceof Error ? err.message : err);
    return no("Something went wrong. Please try again.");
  }
}

// ---- Students

export const joinHub = async (hub: string, confirmed: boolean, delivery = ""): Promise<Result<{ status: string; note?: string }>> =>
  asMe([hub], async (admin, me) => {
    const joined = await attempt("join", async () => ({ status: await call<string>(admin, "hub_join", { p_user: me, p_hub: hub, p_confirmed: confirmed === true, p_delivery: String(delivery ?? "").slice(0, 600) }) }));
    if (!joined.ok || joined.status !== "awaiting_guardian") return joined;
    // Joining worked even if the email didn't: the page then offers to send it again.
    const asked = await askGuardian(admin, me, hub);
    return asked.ok ? joined : { ...joined, note: asked.message };
  });
export const resendGuardianEmail = async (hub: string): Promise<Result<{ sentTo: string }>> => asMe([hub], (admin, me) => askGuardian(admin, me, hub));
export const leaveHub = async (hub: string): Promise<Result> =>
  asMe([hub], (admin, me) => attempt("leave", async () => (await call(admin, "hub_leave", { p_user: me, p_hub: hub }), {})));

export const postInHub = async (hub: string, body: string): Promise<Result> =>
  asMe<object>([hub], (admin, me) => (typeof body === "string" ? writePost(admin, me, hub, body) : Promise.resolve(no("Write a message first."))));
export const removePost = async (post: string): Promise<Result> =>
  asMe([post], (admin, me) => attempt("remove message", async () => (await call(admin, "hub_remove_post", { p_user: me, p_post: post }), {})));
export const reportHub = async (hub: string, post: string | null, reason: string, details: string): Promise<Result> =>
  asMe<object>(post === null ? [hub] : [hub, post], async (admin, me) => {
    if (!Object.hasOwn(REPORT_REASONS, reason)) return no("Choose what is wrong.");
    return attempt("report", async () => (await call(admin, "hub_report", { p_user: me, p_hub: hub, p_post: post, p_reason: reason, p_details: String(details ?? "").slice(0, 1000) }), {}));
  });

// ---- Organisers

export const saveHubForm = async (hub: string | null, form: FormData): Promise<Result<{ id: string; back_for_approval: boolean }>> =>
  asMe(hub === null ? [] : [hub], async (admin, me) => {
    const checked = checkHub(form);
    if (!checked.ok) return no(checked.error);
    return isUuid(checked.values.category_id) ? saveHub(admin, me, hub, checked.values) : no("Choose a category.");
  });

const ORGANISER_ACTIONS = ["submit", "close", "reopen", "delete"];
export const hubAction = async (hub: string, action: string): Promise<Result<{ status: string }>> =>
  asMe([hub], async (admin, me) => {
    if (!ORGANISER_ACTIONS.includes(action)) return no("That can't be done.");
    const files = action === "delete" ? await admin.from("hubs").select("cover_path").eq("id", hub).maybeSingle() : null;
    const materials = action === "delete" ? await admin.from("hub_materials").select("storage_path").eq("hub_id", hub) : null;
    const done = await attempt(action, async () => ({ status: await call<string>(admin, "hub_organiser_action", { p_actor: me, p_hub: hub, p_action: action }) }));
    if (done.ok && action === "delete") await removeHubFiles(admin, [files?.data?.cover_path ?? null, ...(materials?.data ?? []).map((m) => m.storage_path)]);
    return done;
  });

export const decideMember = async (member: string, action: "accept" | "decline" | "remove" | "allow_again"): Promise<Result<{ status: string }>> =>
  asMe([member], (admin, me) => attempt("member", async () => ({ status: await call<string>(admin, "hub_decide_member", { p_actor: me, p_member: member, p_action: action }) })));

export const saveSessionForm = async (hub: string, session: string | null, form: FormData): Promise<Result> =>
  asMe<object>(session === null ? [hub] : [hub, session], async (admin, me) => {
    const checked = checkSession(form);
    return checked.ok ? saveSession(admin, me, hub, session, checked.values) : no(checked.error);
  });
export const deleteSession = async (hub: string, session: string): Promise<Result> =>
  asMe([hub, session], (admin, me) => attempt("delete session", async () => (await call(admin, "hub_delete_session", { p_actor: me, p_hub: hub, p_session: session }), {})));

type FileInfo = { name: string; size: number; type?: string };
const fileProblem = (file: FileInfo, purpose: "cover" | "material") => (purpose === "cover" ? coverProblem(file) : null) ?? validateUpload(file);

export const prepareHubUpload = async (hub: string, purpose: "cover" | "material", file: FileInfo): Promise<Result<{ path: string; token: string }>> =>
  asMe([hub], async (admin, me) => {
    const problem = fileProblem({ name: String(file?.name ?? ""), size: Number(file?.size) }, purpose);
    return problem ? no(problem) : startUpload(admin, me, hub, String(file.name));
  });

/** After the upload: checks what really arrived, then keeps it. */
export const finishHubUpload = async (hub: string, purpose: "cover" | "material", path: string, file: FileInfo): Promise<Result> =>
  asMe<object>([hub], async (admin, me) => {
    const allowed = await call<boolean>(admin, "hub_can_manage", { p_user: me, p_hub: hub });
    const size = allowed ? await uploadedSize(admin, hub, String(path)) : null;
    if (size === null) return no("The file didn't arrive. Please try again.");
    const problem = fileProblem({ name: String(path), size }, purpose);
    if (problem) {
      await removeHubFiles(admin, [path]);
      return no(problem);
    }
    if (purpose === "cover") return setCover(admin, me, hub, path);
    const added = await addMaterial(admin, me, hub, { title: String(file.name).slice(0, 200), storage_path: path, file_type: String(file.type || "application/octet-stream").slice(0, 100), file_size: size });
    if (added.ok && isVideoFile(file.type, path)) after(() => prepareVideoStreams(HUB_BUCKET, [path]));
    return added;
  });
export const removeCover = async (hub: string): Promise<Result> => asMe([hub], (admin, me) => setCover(admin, me, hub, null));
export const addLink = async (hub: string, title: string, url: string): Promise<Result> =>
  asMe<object>([hub], async (admin, me) => {
    const link = String(url).trim();
    if (!isWebLink(link)) return no("The link must start with http:// or https://");
    return addMaterial(admin, me, hub, { title: (String(title).trim() || link).slice(0, 200), url: link.replace(/^https?:/i, (p) => p.toLowerCase()) });
  });
export const removeMaterial = async (hub: string, material: string): Promise<Result> => asMe([hub, material], (admin, me) => deleteMaterial(admin, me, hub, material));

// ---- Administrators (the database checks that they are one)

export const reviewHub = async (hub: string, decision: "approve" | "changes" | "suspend" | "restore", note: string): Promise<Result<{ status: string }>> =>
  asMe([hub], (admin, me) => attempt("review", async () => ({ status: await call<string>(admin, "hub_review", { p_actor: me, p_hub: hub, p_decision: decision, p_note: String(note ?? "").slice(0, 1000) }) })));
export const resolveReport = async (report: string, outcome: "no_action" | "post_removed" | "hub_suspended"): Promise<Result> =>
  asMe([report], (admin, me) => attempt("report decision", async () => (await call(admin, "hub_resolve_report", { p_actor: me, p_report: report, p_outcome: outcome }), {})));

export const saveCategory = async (category: string | null, form: FormData): Promise<Result> =>
  asMe<object>(category === null ? [] : [category], (admin, me) => {
    const get = (n: string) => String(form.get(n) ?? "").trim();
    const name = get("name");
    const age = get("minAge") || "0";
    if (name.length < 2 || name.length > 60) return Promise.resolve(no("Enter a name of 2 to 60 characters."));
    if (!/^\d{1,2}$/.test(age)) return Promise.resolve(no("Enter the youngest age as a number, or 0 for no limit."));
    if (get("icon").length > 8 || get("requirements").length > 1000) return Promise.resolve(no("The icon or the requirements are too long."));
    if (category === null && !["hub", "community", "shop", "shop_physical"].includes(get("kind"))) return Promise.resolve(no("Choose what kind of category it is."));
    return attempt("category", async () => (await call(admin, "hub_save_category", {
      p_actor: me, p_category: category,
      p: { kind: get("kind").replace("_physical", ""), physical: get("kind") === "shop_physical", name, icon: get("icon"), min_age: Number(age), requirements: get("requirements"), active: get("active") !== "no" },
    }), {}));
  });
