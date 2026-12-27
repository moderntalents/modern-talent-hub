// The video player's data: headings, the list of real qualities, and the copies at Bunny Stream
// (lib/video-streams.ts), run against the real migration with a pretend Bunny.

import { test, before, beforeEach, describe, mock } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { as, createTestDb, rejects } from "./helpers/db";
import { fakeAdmin } from "./helpers/fake-admin";
import { ID, seedWorld } from "./helpers/seed";
import { formatVideoTime, previewTime, qualityOptions, videoProblem, videoTitle } from "../lib/video";

const at = (path: string) => pathToFileURL(fileURLToPath(new URL(path, import.meta.url))).href;
const GUID = "657bb740-a71b-4529-a012-528021c31a92";
const SETTINGS = {
  BUNNY_STREAM_LIBRARY_ID: "133",
  BUNNY_STREAM_API_KEY: "api-key",
  BUNNY_STREAM_CDN_HOST: "vz-test.b-cdn.net",
  BUNNY_STREAM_TOKEN_KEY: "SecurityKey",
};

describe("headings and times", () => {
  test("names made up by a phone or app become the lesson's title; a coach's own name is kept", () => {
    for (const name of ["YouCut_20260930_123818321.mp4", "VID_20260101_101010.mp4", "VID-20260101-WA0007.mp4", "IMG_1234.MOV", "20260101_101010.mp4", "WhatsApp Video 2026-01-01 at 10.10.10 AM.mp4"]) {
      assert.equal(videoTitle(name, "Blocks", 0, 1), "Blocks", name);
    }
    assert.equal(videoTitle("VID_1.mp4", "Blocks", 1, 3), "Blocks – video 2");
    assert.equal(videoTitle("Low_block part 1.mp4", "Blocks", 0, 1), "Low block part 1");
    assert.equal(videoTitle("Warm up.mp4", "Blocks", 0, 2), "Warm up");
  });

  test("times read like a clock", () => {
    assert.deepEqual([31, 0, 308, 3725, NaN].map(formatVideoTime), ["0:31", "0:00", "5:08", "1:02:05", "0:00"]);
  });
});

describe("the preview picture and problems", () => {
  test("the picture is taken a little way in, and always inside the video", () => {
    assert.deepEqual([31, 596, 4, NaN].map(previewTime), [3.1, 5, 0.4, 0]);
  });

  test("a damaged file, a lost connection and a video that won't open are told apart", () => {
    assert.match(videoProblem(3), /damaged/);
    assert.match(videoProblem(2), /internet/);
    for (const code of [4, 1, undefined]) assert.match(videoProblem(code), /couldn't be opened/);
  });
});

describe("the quality menu", () => {
  const level = (lines: number, width: number, height: number) => ({ width, height, uri: `https://x/v/${lines}p/video.m3u8` });
  const all = [level(240, 426, 240), level(360, 640, 360), level(720, 1280, 720), level(1080, 1920, 1080)];

  test("lists only versions that exist, best first, pointing at the right one", () => {
    assert.deepEqual(qualityOptions(all).map((q) => [q.label, q.level]), [["1080p Full HD", 3], ["720p HD", 2], ["360p", 1], ["240p", 0]]);
    assert.deepEqual(qualityOptions([]), []);
  });

  test("never offers more than the original has", () => {
    assert.deepEqual(qualityOptions(all, { width: 1280, height: 720 }).map((q) => q.label), ["720p HD", "360p", "240p"]);
  });

  test("an upright phone video is named by its short side", () => {
    assert.equal(qualityOptions([{ width: 720, height: 1280, uri: "a.m3u8" }], { width: 720, height: 1280 })[0].label, "720p HD");
  });
});

describe("copies at Bunny Stream", () => {
  let db: PGlite;
  let streams: typeof import("../lib/video-streams");
  let calls: string[];
  let bunnyStatus: number;
  let locked: boolean;
  let failUpload: boolean;
  let duringUpload: (() => Promise<unknown>) | null;

  const BUCKET = "lesson-materials";
  const PATH = "lesson-1/video.mp4";
  const rows = () => as(db, "service", async () => (await db.query<Record<string, unknown>>("select * from video_streams order by storage_path")).rows);
  const age = () => as(db, "service", () => db.exec("update video_streams set updated_at = now() - interval '1 hour'"));

  before(async () => {
    db = await createTestDb();
    await seedWorld(db);
    const admin = {
      ...fakeAdmin(db),
      storage: { from: () => ({ createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://storage.test/${path}` }, error: null }) }) },
    };
    mock.module(at("../lib/supabase/admin.ts"), { namedExports: { createAdminClient: () => admin } });
    streams = await import("../lib/video-streams");
  });

  beforeEach(async () => {
    Object.assign(process.env, SETTINGS);
    await as(db, "service", () => db.exec("delete from video_streams"));
    calls = [];
    bunnyStatus = 4;
    locked = true;
    failUpload = false;
    duringUpload = null;
    mock.method(console, "error", () => {});
    mock.method(globalThis, "fetch", async (input: string, init: RequestInit = {}) => {
      const url = String(input);
      const method = init.method ?? "GET";
      if (url.startsWith("https://storage.test/")) return new Response("the original");
      if (url.startsWith("https://vz-test") || url.startsWith("https://player.")) return new Response("", { status: locked ? 403 : 200 });
      assert.ok(url.startsWith("https://video.bunnycdn.com/library/133/videos"), url);
      assert.equal((init.headers as Record<string, string>).AccessKey, "api-key");
      calls.push(method);
      if (method === "POST") return Response.json({ guid: GUID });
      if (method === "PUT") {
        await duringUpload?.();
        return new Response("{}", { status: failUpload ? 500 : 200 });
      }
      if (method === "DELETE") return new Response("{}", { status: 404 });
      return Response.json({ status: bunnyStatus, width: 1080, height: 1920, length: 31, rotation: 0 });
    });
  });

  test("the signed link is exactly what Bunny's own code makes, and covers one video's folder", () => {
    assert.equal(
      streams.signStreamUrl("vz-test.b-cdn.net", "SecurityKey", GUID, "playlist.m3u8", 1598024587),
      `https://vz-test.b-cdn.net/bcdn_token=HS256-kWAH_Nl2viAwNyXLpGeE9j1IdZHu13oFjTmbTdUrTyQ&token_path=%2F${GUID}%2F&expires=1598024587/${GUID}/playlist.m3u8`,
    );
  });

  test("without settings nothing is sent, looked up or deleted", async () => {
    delete process.env.BUNNY_STREAM_TOKEN_KEY;
    await streams.prepareVideoStreams(BUCKET, [PATH]);
    await streams.removeVideoStreams(BUCKET, [PATH]);
    assert.equal((await streams.getVideoStreams(BUCKET, [PATH])).size, 0);
    assert.deepEqual([calls, await rows()], [[], []]);
  });

  test("a video is sent once, then offered when it is finished", async () => {
    await Promise.all([streams.prepareVideoStreams(BUCKET, [PATH]), streams.prepareVideoStreams(BUCKET, [PATH])]);
    assert.equal(calls.filter((c) => c === "PUT").length, 1, "two visitors at once send it once");
    if ((await rows())[0].status === "processing") {
      assert.equal((await streams.getVideoStreams(BUCKET, [PATH])).size, 0, "not offered early");
      await streams.prepareVideoStreams(BUCKET, [PATH]);
    }
    const stream = (await streams.getVideoStreams(BUCKET, [PATH, "other/file.mp4"])).get(PATH)!;
    assert.match(stream.hls, new RegExp(`/${GUID}/playlist\\.m3u8$`));
    assert.match(stream.poster, /\/thumbnail\.jpg$/);
    assert.deepEqual([stream.width, stream.height, stream.duration], [1080, 1920, 31]);
    assert.equal((await streams.getVideoStreams("activity-materials", [PATH])).size, 0);
  });

  test("still converting: it waits", async () => {
    bunnyStatus = 3;
    await streams.prepareVideoStreams(BUCKET, [PATH]);
    await streams.prepareVideoStreams(BUCKET, [PATH]);
    assert.equal((await rows())[0].status, "processing");
  });

  test("a copy that opens without a token is never used", async () => {
    locked = false;
    await streams.prepareVideoStreams(BUCKET, [PATH]);
    await streams.prepareVideoStreams(BUCKET, [PATH]);
    assert.equal((await rows())[0].status, "processing");
    assert.equal((await streams.getVideoStreams(BUCKET, [PATH])).size, 0);
  });

  test("a failure is tried again later, three times in all", async () => {
    failUpload = true;
    await streams.prepareVideoStreams(BUCKET, [PATH]);
    await streams.prepareVideoStreams(BUCKET, [PATH]);
    assert.deepEqual([(await rows())[0].status, (await rows())[0].attempts], ["failed", 1], "not straight away");
    for (let i = 0; i < 4; i++) {
      await age();
      await streams.prepareVideoStreams(BUCKET, [PATH]);
    }
    assert.equal((await rows())[0].attempts, 3);
    assert.equal(calls.filter((c) => c === "PUT").length, 3);
  });

  test("deleting the original deletes the copy, also while it is still being sent", async () => {
    await streams.prepareVideoStreams(BUCKET, [PATH]);
    calls = [];
    await streams.removeVideoStreams(BUCKET, [PATH]);
    assert.deepEqual([calls, await rows()], [["DELETE"], []]);

    duringUpload = () => streams.removeVideoStreams(BUCKET, [PATH]);
    await streams.prepareVideoStreams(BUCKET, [PATH]);
    assert.equal(calls.at(-1), "DELETE");
    assert.deepEqual(await rows(), []);
  });

  test("students, coaches and visitors can't read or change the table", async () => {
    await streams.prepareVideoStreams(BUCKET, [PATH]);
    for (const actor of ["anon", { id: ID.S1 }, { id: ID.T1 }] as const) {
      assert.ok(await rejects(db, actor, "select * from video_streams"));
      assert.ok(await rejects(db, actor, "insert into video_streams (bucket, storage_path) values ('lesson-materials', 'x')"));
      assert.ok(await rejects(db, actor, "delete from video_streams"));
    }
  });
});
