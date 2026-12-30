// Installing the website as an app (PWA) is the only install option people see. The Android APK
// still works and can still update, for people who already have it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import sharp from "sharp";
import { askToInstall, deviceOf, INSTALL_EVENT, INSTALL_LISTENER, INSTALL_PAGE, isInAppBrowser, isInstalledApp } from "../lib/pwa";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r/g, "");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name).replaceAll("\\", "/");
    return statSync(path).isDirectory() ? files(path) : [path];
  });

const UA = {
  chromeAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
  facebook: "Mozilla/5.0 (Linux; Android 14; Pixel 7; wv) AppleWebKit/537.36 Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0]",
};

test("each device gets its own steps", () => {
  assert.equal(deviceOf(UA.chromeAndroid, 5), "android");
  assert.equal(deviceOf(UA.iphone, 5), "iphone");
  assert.equal(deviceOf(UA.mac, 5), "iphone", "an iPad calls itself a Mac");
  assert.equal(deviceOf(UA.mac, 0), "computer");
  assert.equal(deviceOf(UA.windows, 10), "computer");
  assert.equal(isInAppBrowser(UA.facebook), true);
  for (const ua of [UA.chromeAndroid, UA.iphone, UA.mac, UA.windows]) assert.equal(isInAppBrowser(ua), false);
});

function fakeWindow(standalone = false) {
  const target = new EventTarget();
  return Object.assign(target, { mthInstall: undefined as unknown, matchMedia: () => ({ matches: standalone }) });
}
async function withWindow<T>(win: ReturnType<typeof fakeWindow>, run: () => T | Promise<T>): Promise<T> {
  const g = globalThis as { window?: unknown };
  const before = g.window;
  g.window = win;
  try {
    return await run();
  } finally {
    g.window = before;
  }
}

test("the browser's offer is kept for our button, used once, and cleared after installing", async () => {
  const win = fakeWindow();
  let changes = 0;
  win.addEventListener(INSTALL_EVENT, () => changes++);
  vm.runInNewContext(INSTALL_LISTENER, { window: win, Event });
  await withWindow(win, async () => {
    assert.equal(await askToInstall(), "unavailable");
    let shown = 0;
    const offer = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: async () => void shown++,
      userChoice: Promise.resolve({ outcome: "accepted" as const }),
    });
    win.dispatchEvent(offer);
    assert.equal(offer.defaultPrevented, true, "nothing pops up by itself");
    assert.equal(win.mthInstall, offer);
    assert.equal(await askToInstall(), "accepted");
    assert.equal(shown, 1);
    assert.equal(await askToInstall(), "unavailable", "an offer works once");
    win.mthInstall = Object.assign(new Event("x"), { prompt: async () => { throw new Error("no"); }, userChoice: new Promise(() => {}) });
    assert.equal(await askToInstall(), "unavailable", "a refused prompt falls back to the steps");
    win.mthInstall = offer;
    win.dispatchEvent(new Event("appinstalled"));
    assert.equal(win.mthInstall, null);
  });
  assert.ok(changes >= 3);
});

test("inside the installed app there is nothing to install", async () => {
  await withWindow(fakeWindow(true), () => assert.equal(isInstalledApp(), true));
  await withWindow(fakeWindow(false), () => assert.equal(isInstalledApp(), false));
});

test("no page offers the APK; old /download links open the install page", () => {
  for (const file of [...files("app"), ...files("components")].filter((f) => /\.tsx?$/.test(f))) {
    const code = read(file);
    if (file !== "components/AppUpdateNotice.tsx" && file !== "app/download/android/route.ts") {
      assert.doesNotMatch(code, /ANDROID_DOWNLOAD|ANDROID_RELEASE|["'`]\/download|\.apk\b|Download Android/i, file);
    }
  }
  assert.match(read("app/download/page.tsx"), /redirect\(INSTALL_PAGE\)/);
  assert.equal(INSTALL_PAGE, "/install");
  for (const file of ["app/page.tsx", "components/nav/AppShell.tsx", "app/account/page.tsx"]) assert.match(read(file), /<InstallAppButton/, file);
});

test("a phone with an older Android app still gets its update, straight from the file's address", () => {
  const notice = read("components/AppUpdateNotice.tsx");
  assert.match(notice, /if \(!isNativeApp\(\)\) return;/);
  assert.match(notice, /\$\{SITE_URL\}\$\{ANDROID_DOWNLOAD_PATH\}/);
});

test("the manifest meets the browsers' install rules and keeps the same app identity", async () => {
  const m = JSON.parse(read("public/manifest.json"));
  assert.deepEqual([m.id, m.start_url, m.scope, m.display], ["/", "/", "/", "standalone"]);
  assert.ok(m.name && m.short_name.length <= 12);
  assert.equal(m.prefer_related_applications, undefined, "browsers must not send people to an APK");
  for (const icon of m.icons) {
    const { width, height } = await sharp(`public${icon.src}`).metadata();
    assert.equal(`${width}x${height}`, icon.sizes, icon.src);
    assert.equal((await sharp(`public${icon.src}`).stats()).isOpaque, true, icon.src);
  }
  for (const purpose of ["any", "maskable"]) {
    assert.deepEqual(m.icons.filter((i: { purpose: string }) => i.purpose === purpose).map((i: { sizes: string }) => i.sizes), ["192x192", "512x512"]);
  }
  // Android cuts maskable icons to a circle of 80%: everything outside it must be plain white.
  const { data, info } = await sharp("public/icons/maskable-512.png").removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
    if (Math.hypot(x - 256, y - 256) <= 205) continue;
    const at = (y * 512 + x) * info.channels;
    assert.ok(Math.min(data[at], data[at + 1], data[at + 2]) > 235, `logo cut off at ${x},${y}`);
  }
});

/** Runs public/sw.js the way a browser does, with a network that can be switched off. */
function worker(search: string) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const stored = new Map<string, string[]>([["mth-shell-v1", ["/manifest.json"]]]);
  const net = { online: true, asked: [] as string[] };
  const origin = "https://www.moderntalenthub.online";
  const pathOf = (r: string | { url: string }) => (typeof r === "string" ? r : new URL(r.url).pathname);
  vm.runInNewContext(read("public/sw.js"), {
    URL,
    Response: { error: () => "browser error" },
    self: { location: { href: `${origin}/sw.js${search}`, origin }, addEventListener: (n: string, h: (e: unknown) => void) => (handlers[n] = h), skipWaiting() {}, clients: { claim() {} } },
    caches: {
      open: async (name: string) => ({ addAll: async (list: string[]) => void stored.set(name, [...list]) }),
      keys: async () => [...stored.keys()],
      delete: async (name: string) => stored.delete(name),
      match: async (r: string | { url: string }) => ([...stored.values()].some((l) => l.includes(pathOf(r))) ? `saved ${pathOf(r)}` : undefined),
    },
    fetch: async (r: { url: string }) => {
      net.asked.push(pathOf(r));
      if (!net.online) throw new TypeError("offline");
      return `live ${pathOf(r)}`;
    },
  });
  const run = async (name: string) => {
    let done: Promise<unknown> = Promise.resolve();
    handlers[name]({ waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  };
  /** What the worker answers, or "untouched" when the browser handles the request itself. */
  const ask = async (path: string, mode = "navigate", method = "GET") => {
    let answer: unknown = "untouched";
    handlers.fetch({ request: { url: path.startsWith("http") ? path : origin + path, mode, method }, respondWith: (p: unknown) => (answer = p) });
    return await answer;
  };
  return { run, ask, net, stored };
}

test("offline page: only without a connection, only for pages, and nothing personal is stored", async () => {
  const sw = worker("?pwa=1");
  await sw.run("install");
  await sw.run("activate");
  assert.deepEqual([...sw.stored.keys()], ["mth-shell-v2"], "the old store is cleared");
  for (const path of sw.stored.get("mth-shell-v2")!) assert.ok(statSync(`public${path}`).isFile(), path);

  assert.equal(await sw.ask("/student"), "live /student");
  sw.net.online = false;
  assert.equal(await sw.ask("/student"), "saved /offline.html");
  assert.equal(await sw.ask("/icons/icon-192.png", "no-cors"), "saved /icons/icon-192.png");
  for (const path of ["/auth/callback", "/api/mpesa/callback", "/download/android"]) assert.equal(await sw.ask(path), "untouched", path);
  assert.equal(await sw.ask("/student", "cors"), "untouched", "data requests always go to the network");
  assert.equal(await sw.ask("/student", "navigate", "POST"), "untouched");
  assert.equal(await sw.ask("https://example.supabase.co/rest/v1/profiles"), "untouched");
  assert.equal(sw.stored.get("mth-shell-v2")!.length, 5, "visiting pages stores nothing");
});

test("the Android app keeps its own offline page", async () => {
  const sw = worker("");
  await sw.run("install");
  sw.net.online = false;
  assert.equal(await sw.ask("/student"), "untouched");
  assert.match(read("components/RegisterServiceWorker.tsx"), /isNativeApp\(\) \? "\/sw\.js" : "\/sw\.js\?pwa=1"/);
});
