// The one place that says which Android app version the website offers.
//
// The APK file itself is NOT stored in this repository or on the website. It is attached to a
// GitHub Release of this (public) repository, made from the exact file that the "Android release
// APK" workflow built, signed and verified. The website only links to it, through
// /download/android, so the address people share never changes between versions.
//
// To offer a new version: build it with the workflow, attach that file to a new GitHub Release
// (tag v<version>), then update the values below to match — see docs/android-release-signing.md.

export interface AndroidRelease {
  /** versionName in android/app/build.gradle, e.g. "1.0.1". */
  version: string;
  /** versionCode in android/app/build.gradle. Every new APK must have a higher number. */
  versionCode: number;
  /** File name of the APK attached to the GitHub Release. */
  fileName: string;
  /** Size shown next to the button. */
  sizeLabel: string;
  /** SHA-256 checksum of the APK, as printed by the workflow. */
  sha256: string;
  /** Where the APK is downloaded from (the GitHub Release asset). */
  downloadUrl: string;
  /** Short "what's new" lines, shown on /download and in the in-app update notice. */
  whatsNew: string[];
}

const REPO = "moderntalents/modern-talent-hub";

export function releaseAssetUrl(version: string, fileName: string): string {
  return `https://github.com/${REPO}/releases/download/v${version}/${fileName}`;
}

export const ANDROID_RELEASE: AndroidRelease = {
  version: "1.0.1",
  versionCode: 2,
  fileName: "ModernTalentHub-1.0.1.apk",
  sizeLabel: "3.7 MB",
  sha256: "717c55b00067f05916c6bcbb169a40beac05f19e03b62dc45da0babca7e699fc",
  downloadUrl: releaseAssetUrl("1.0.1", "ModernTalentHub-1.0.1.apk"),
  whatsNew: [
    "Opens the official website, www.moderntalenthub.online.",
    "Sign in with email or with Google.",
    "Signed with the official Modern Talent Hub key.",
  ],
};

/** The website address that starts the download. Share this one: it always serves the latest version. */
export const ANDROID_DOWNLOAD_PATH = "/download/android";
/** The page with the button, the version and the installation steps. */
export const ANDROID_DOWNLOAD_PAGE = "/download";

/**
 * True when the installed app (its versionCode, as Android reports it) is older than the version the
 * website offers. Anything unreadable counts as "no update", so a glitch never nags people.
 */
export function isUpdateAvailable(installedBuild: string | number | undefined | null, latest: number = ANDROID_RELEASE.versionCode): boolean {
  const installed = typeof installedBuild === "number" ? installedBuild : Number.parseInt(String(installedBuild ?? ""), 10);
  if (!Number.isInteger(installed) || installed <= 0) return false;
  return installed < latest;
}
