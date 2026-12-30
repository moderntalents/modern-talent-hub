// Installing the website as an app (PWA). This is the only install option the website shows.
// The Android APK (lib/android-app.ts) stays available to people who already have it.

/** The page with the install button and the steps for each kind of device. */
export const INSTALL_PAGE = "/install";

export type Device = "android" | "iphone" | "computer";

/** Which steps to show. An iPad calls itself a Mac, so a Mac with a touch screen counts as an iPad. */
export function deviceOf(userAgent: string, touchPoints = 0): Device {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "iphone";
  if (/Macintosh/i.test(userAgent) && touchPoints > 1) return "iphone";
  if (/Android/i.test(userAgent)) return "android";
  return "computer";
}

/** Browsers inside Facebook, Instagram and other apps can't install anything. */
export function isInAppBrowser(userAgent: string): boolean {
  return /FBAN|FBAV|FB_IAB|Instagram|Line\/|TikTok|musical_ly|Snapchat|; wv\)/i.test(userAgent);
}

/** What Chrome, Edge and Samsung Internet hand over when the site can be installed with one tap. */
export interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    mthInstall?: InstallPrompt | null;
  }
}

/** Sent on `window` when `window.mthInstall` changes. */
export const INSTALL_EVENT = "mth-install";

/**
 * Runs before the page's own code: the browser offers the install early and only once, so it is kept
 * for our button. Nothing pops up by itself.
 */
export const INSTALL_LISTENER = `window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.mthInstall=e;window.dispatchEvent(new Event("${INSTALL_EVENT}"))});window.addEventListener("appinstalled",function(){window.mthInstall=null;window.dispatchEvent(new Event("${INSTALL_EVENT}"))});`;

/** True when the website is open as an installed app, not in a browser tab. */
export function isInstalledApp(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function subscribeInstall(changed: () => void): () => void {
  const mode = window.matchMedia("(display-mode: standalone)");
  window.addEventListener(INSTALL_EVENT, changed);
  mode.addEventListener?.("change", changed);
  return () => {
    window.removeEventListener(INSTALL_EVENT, changed);
    mode.removeEventListener?.("change", changed);
  };
}

/** Shows the browser's own install window. The browser allows each offer to be used once. */
export async function askToInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const offer = window.mthInstall;
  if (!offer) return "unavailable";
  window.mthInstall = null;
  try {
    await offer.prompt();
    return (await offer.userChoice).outcome;
  } catch {
    return "unavailable";
  } finally {
    window.dispatchEvent(new Event(INSTALL_EVENT));
  }
}
