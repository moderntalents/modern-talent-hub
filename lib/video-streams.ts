import "server-only";
import { createHmac } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";

// Copies of uploaded videos at Bunny Stream, which offers each one in several qualities (HLS).
//
// Who may watch is decided elsewhere and unchanged: a page first asks Storage for the original file's signed link
// as the signed-in person, and only asks for a stream when it got one. The original always stays in Storage and
// plays whenever a copy isn't ready, so nothing here may ever break a page: every function reports and carries on.
//
// There is no schedule to set up. Adding a video sends it; opening a page checks on (or sends) its videos
// afterwards, which also covers videos uploaded before this existed.

type Admin = ReturnType<typeof createAdminClient>;
type Row = Database["public"]["Tables"]["video_streams"]["Row"];

export type VideoBucket = "lesson-materials" | "activity-materials" | "hub-files";
export type VideoStream = {
  hls: string;
  poster: string;
  width: number | null;
  height: number | null;
  duration: number | null;
};

const API = "https://video.bunnycdn.com/library";
const LINK_SECONDS = 60 * 60; // the same as the original file's signed link
const RETRY_AFTER_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const MAX_BYTES = 200 * 1024 * 1024; // held in memory while sending; uploads are capped far lower

function settings() {
  const library = process.env.BUNNY_STREAM_LIBRARY_ID?.trim();
  const apiKey = process.env.BUNNY_STREAM_API_KEY?.trim();
  const host = process.env.BUNNY_STREAM_CDN_HOST?.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const tokenKey = process.env.BUNNY_STREAM_TOKEN_KEY?.trim();
  return library && apiKey && host && tokenKey ? { library, apiKey, host, tokenKey } : null;
}
type Settings = NonNullable<ReturnType<typeof settings>>;

function report(step: string, err: unknown) {
  console.error(`[video-streams] ${step}:`, err instanceof Error ? err.message : err);
}

/**
 * A link to one file of one video, allowing that video's folder only. The token sits in the path so that the
 * playlist's own pieces inherit it. https://bunny.net/docs/cdn/security/token-authentication/advanced
 */
export function signStreamUrl(host: string, tokenKey: string, videoId: string, file: string, expires: number): string {
  const folder = `/${videoId}/`;
  const token = createHmac("sha256", tokenKey).update(`${folder}${expires}token_path=${folder}`).digest("base64url");
  return `https://${host}/bcdn_token=HS256-${token}&token_path=${encodeURIComponent(folder)}&expires=${expires}${folder}${file}`;
}

/** Links for the videos that are ready, by storage path. Pass only files this person was already allowed to open. */
export async function getVideoStreams(bucket: VideoBucket, paths: string[]): Promise<Map<string, VideoStream>> {
  const streams = new Map<string, VideoStream>();
  const bunny = settings();
  if (!bunny || paths.length === 0) return streams;
  try {
    const { data, error } = await createAdminClient()
      .from("video_streams")
      .select("*")
      .eq("bucket", bucket)
      .eq("status", "ready")
      .in("storage_path", paths);
    if (error) throw new Error(error.message);
    const expires = Math.floor(Date.now() / 1000) + LINK_SECONDS;
    for (const row of data ?? []) {
      if (!row.provider_video_id) continue;
      const link = (file: string) => signStreamUrl(bunny.host, bunny.tokenKey, row.provider_video_id!, file, expires);
      streams.set(row.storage_path, {
        hls: link("playlist.m3u8"),
        poster: link("thumbnail.jpg"),
        width: row.width,
        height: row.height,
        duration: row.duration_seconds,
      });
    }
  } catch (err) {
    report("could not look up streams", err);
  }
  return streams;
}

async function call(bunny: Settings, method: string, path: string, body?: BodyInit, type?: string) {
  const res = await fetch(`${API}/${bunny.library}/videos${path}`, {
    method,
    headers: { AccessKey: bunny.apiKey, accept: "application/json", ...(type ? { "content-type": type } : {}) },
    body,
    cache: "no-store",
  });
  // A copy that is already gone is what a deletion wants.
  if (!res.ok && !(method === "DELETE" && res.status === 404)) throw new Error(`Bunny ${method} answered ${res.status}`);
  return res;
}

async function update(admin: Admin, id: string, from: Row["status"], values: Partial<Row>): Promise<boolean> {
  const { data, error } = await admin
    .from("video_streams")
    .update({ ...values, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", from)
    .select("id");
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

// The caller has claimed the row, so only one request ever sends a video.
async function send(admin: Admin, bunny: Settings, row: Row) {
  let videoId: string | null = null;
  try {
    const { data, error } = await admin.storage.from(row.bucket).createSignedUrl(row.storage_path, 10 * 60);
    if (error) throw new Error(`original not available: ${error.message}`);
    const file = await fetch(data.signedUrl, { cache: "no-store" });
    if (!file.ok) throw new Error(`original answered ${file.status}`);
    if (Number(file.headers.get("content-length")) > MAX_BYTES) throw new Error("original is too large to send");

    // The title is our own reference: a file name could hold a child's name.
    const created = await call(bunny, "POST", "", JSON.stringify({ title: row.id }), "application/json");
    videoId = ((await created.json()) as { guid: string }).guid;
    // Remembered before the file goes, so that it can always be found and deleted. False: removed meanwhile.
    if (!(await update(admin, row.id, "sending", { provider_video_id: videoId }))) {
      await call(bunny, "DELETE", `/${videoId}`);
      return;
    }
    await call(bunny, "PUT", `/${videoId}`, await file.arrayBuffer(), "application/octet-stream");
    if (!(await update(admin, row.id, "sending", { status: "processing" }))) await call(bunny, "DELETE", `/${videoId}`);
  } catch (err) {
    report(`sending ${row.id}`, err);
    await update(admin, row.id, "sending", { status: "failed" }).catch((e) => report("could not record a failure", e));
  }
}

/** True when neither the video files nor Bunny's own player page open without a token. */
async function isLocked(bunny: Settings, videoId: string): Promise<boolean> {
  const answers = await Promise.all([
    fetch(`https://${bunny.host}/${videoId}/playlist.m3u8`, { cache: "no-store" }),
    fetch(`https://player.mediadelivery.net/embed/${bunny.library}/${videoId}`, { cache: "no-store" }),
  ]);
  return answers.every((res) => res.status === 401 || res.status === 403);
}

async function checkProgress(admin: Admin, bunny: Settings, row: Row) {
  try {
    const video = (await (await call(bunny, "GET", `/${row.provider_video_id}`)).json()) as {
      status: number;
      width: number;
      height: number;
      length: number;
      rotation?: number | null;
    };
    // 4 = finished, 5 = could not be converted, 6 = upload failed; anything else is still in progress.
    if (video.status === 5 || video.status === 6) {
      await update(admin, row.id, "processing", { status: "failed" });
    } else if (video.status === 4) {
      if (!(await isLocked(bunny, row.provider_video_id!))) {
        report(`checking ${row.id}`, "the copy opens without a token, so it is not used. Turn on both token settings in Bunny.");
        return;
      }
      const sideways = Math.abs(video.rotation ?? 0) % 180 === 90;
      await update(admin, row.id, "processing", {
        status: "ready",
        width: (sideways ? video.height : video.width) || null,
        height: (sideways ? video.width : video.height) || null,
        duration_seconds: video.length || null,
      });
    }
  } catch (err) {
    report(`checking ${row.id}`, err);
  }
}

async function finishDeleting(admin: Admin, bunny: Settings, row: Pick<Row, "id" | "provider_video_id">) {
  try {
    if (row.provider_video_id) await call(bunny, "DELETE", `/${row.provider_video_id}`);
    const { error } = await admin.from("video_streams").delete().eq("id", row.id).eq("status", "deleting");
    if (error) throw new Error(error.message);
  } catch (err) {
    report(`deleting ${row.id}`, err); // stays "deleting", and is tried again by the next prepareVideoStreams
  }
}

/** Sends new videos and checks on earlier ones. Run it with after(), so that nobody waits for it. */
export async function prepareVideoStreams(bucket: VideoBucket, paths: string[]): Promise<void> {
  const bunny = settings();
  if (!bunny || paths.length === 0) return;
  try {
    const admin = createAdminClient();
    const [{ data: rows, error }, { data: leftovers }] = await Promise.all([
      admin.from("video_streams").select("*").eq("bucket", bucket).in("storage_path", paths),
      admin.from("video_streams").select("id, provider_video_id").eq("status", "deleting").limit(5),
    ]);
    if (error) throw new Error(error.message);
    const known = new Map((rows ?? []).map((row) => [row.storage_path, row]));

    // One at a time: each file is held in memory while it is sent.
    for (const path of paths) {
      const row = known.get(path);
      if (!row) {
        // The unique key lets only one of several visitors claim it.
        const { data: claimed } = await admin
          .from("video_streams")
          .upsert({ bucket, storage_path: path }, { onConflict: "bucket,storage_path", ignoreDuplicates: true })
          .select("*");
        if (claimed?.[0]) await send(admin, bunny, claimed[0]);
      } else if (row.status === "processing") {
        await checkProgress(admin, bunny, row);
      } else if (
        (row.status === "failed" || row.status === "sending") &&
        row.attempts < MAX_ATTEMPTS &&
        Date.now() - Date.parse(row.updated_at) > RETRY_AFTER_MS
      ) {
        const { data: claimed } = await admin
          .from("video_streams")
          .update({ status: "sending", attempts: row.attempts + 1, provider_video_id: null, updated_at: new Date().toISOString() })
          .eq("id", row.id)
          .eq("status", row.status)
          .eq("attempts", row.attempts)
          .select("*");
        if (claimed?.[0]) {
          if (row.provider_video_id) await call(bunny, "DELETE", `/${row.provider_video_id}`).catch((e) => report("removing a failed copy", e));
          await send(admin, bunny, claimed[0]);
        }
      }
    }
    for (const row of leftovers ?? []) await finishDeleting(admin, bunny, row);
  } catch (err) {
    report("could not prepare videos", err);
  }
}

/** Removes the copies of files that are being deleted. Call it wherever originals are deleted. */
export async function removeVideoStreams(bucket: string, paths: string[]): Promise<void> {
  const bunny = settings();
  if (!bunny || paths.length === 0) return;
  try {
    const admin = createAdminClient();
    // Marked first: students stop getting links at once, and a video still being sent is cleaned up by its sender.
    const { data, error } = await admin
      .from("video_streams")
      .update({ status: "deleting", updated_at: new Date().toISOString() })
      .eq("bucket", bucket)
      .in("storage_path", paths)
      .select("id, provider_video_id");
    if (error) throw new Error(error.message);
    for (const row of data ?? []) await finishDeleting(admin, bunny, row);
  } catch (err) {
    report("could not remove copies", err);
  }
}
