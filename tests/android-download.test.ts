// The website no longer shows the Android app (tests/pwa-install.test.ts), but phones that have it still
// update from it. The download must always point at the version that android/app/build.gradle
// builds, at a GitHub Release of this repository, and must never offer the old, broken APK.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  ANDROID_DOWNLOAD_PATH,
  ANDROID_RELEASE,
  isUpdateAvailable,
  releaseAssetUrl,
} from "../lib/android-app";
import { GET } from "../app/download/android/route";

const gradle = readFileSync("android/app/build.gradle", "utf8");

test("the offered version matches android/app/build.gradle", () => {
  const code = Number(gradle.match(/versionCode\s+(\d+)/)?.[1]);
  const name = gradle.match(/versionName\s+"([^"]+)"/)?.[1];
  assert.equal(ANDROID_RELEASE.versionCode, code);
  assert.equal(ANDROID_RELEASE.version, name);
  assert.equal(ANDROID_RELEASE.fileName, `ModernTalentHub-${name}.apk`);
});

test("the download is the matching GitHub Release file of this repository, over https", () => {
  const { version, fileName, downloadUrl } = ANDROID_RELEASE;
  assert.equal(downloadUrl, releaseAssetUrl(version, fileName));
  assert.equal(
    downloadUrl,
    `https://github.com/moderntalents/modern-talent-hub/releases/download/v${version}/${fileName}`,
  );
  assert.match(ANDROID_RELEASE.sha256, /^[0-9a-f]{64}$/);
});

test("/download/android redirects to the current APK and is never cached", () => {
  const res = GET();
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), ANDROID_RELEASE.downloadUrl);
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("the download lives at a fixed address", () => {
  assert.equal(ANDROID_DOWNLOAD_PATH, "/download/android");
});

test("the old November APK is not served by the website", () => {
  assert.equal(existsSync("public/download/ModernTalentHub.apk"), false);
  assert.equal(existsSync("public/download"), false);
});

test("the update notice appears only for an older installed app", () => {
  const latest = ANDROID_RELEASE.versionCode;
  assert.equal(isUpdateAvailable(String(latest - 1)), true);
  assert.equal(isUpdateAvailable(latest), false);
  assert.equal(isUpdateAvailable(String(latest + 1)), false);
  assert.equal(isUpdateAvailable("1", 3), true);
  // Unreadable versions never nag.
  for (const odd of [undefined, null, "", "abc", "0", "-4"]) assert.equal(isUpdateAvailable(odd), false);
});
