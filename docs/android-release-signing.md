# Android release signing (Modern Talent Hub app)

The workflow **Android release APK** (`.github/workflows/android-release-apk.yml`) builds the
signed APK of the existing Capacitor app (`android/`, package `com.moderntalentshub.app`) from
`main`. It needs a signing key that **only the owner creates and keeps**. Nobody else, including
Claude, ever sees the key file or its password.

> **Keep the key forever.** Every future update of the app must be signed with the same key.
> If it is lost, installed apps can no longer be updated; users would have to uninstall and
> install a new app.

## 1. Create the signing key (Windows, once)

You need `keytool`, which comes with Java.

1. Check whether it is already there. Open **PowerShell** and run:
   ```powershell
   keytool -help
   ```
   If PowerShell says `keytool` is not recognised, install Java 21 (free):
   ```powershell
   winget install EclipseAdoptium.Temurin.21.JDK
   ```
   then **close and reopen PowerShell**. (If Android Studio is installed you can instead use
   `& "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe"` in place of `keytool`.)

2. Make a private folder for the key:
   ```powershell
   New-Item -ItemType Directory -Force "$env:USERPROFILE\Documents\MTH-signing"
   ```

3. Create the key:
   ```powershell
   keytool -genkeypair -v -storetype PKCS12 -keystore "$env:USERPROFILE\Documents\MTH-signing\mth-release.jks" -alias mth-release -keyalg RSA -keysize 4096 -validity 10000
   ```
   - It asks for a **keystore password**: choose a long, unique one and type it twice. It is
     typed into the window, not into the command, so it is not saved in PowerShell history.
   - It asks for your name, organisation, city, etc. These go inside the certificate. Entering
     `Modern Talent Hub` for name and organisation and `KE` for the country is enough.
   - With this key type the **key password is the same as the keystore password**.

4. Save the password in a password manager **now**.

5. Back up `mth-release.jks` to **two** safe places that are not this PC (for example an
   encrypted USB stick kept at home, and a private cloud folder). Never email it or send it in
   chat.

## 2. Read the key's public fingerprint

```powershell
keytool -list -v -keystore "$env:USERPROFILE\Documents\MTH-signing\mth-release.jks" -alias mth-release
```
Type the password when asked. Copy the line **`SHA256:`** under "Certificate fingerprints"
(for example `AB:CD:12:…`). This fingerprint is **public** (not a secret); the workflow uses it to
prove every APK was signed with this exact key.

## 3. Add the key to GitHub

1. GitHub → repository **moderntalents/modern-talent-hub** → **Settings** → **Environments** →
   **New environment** → name it exactly `android-release` → **Configure environment**.
2. **Deployment branches and tags** → **Selected branches and tags** → add `main`.
   *(Optional but recommended: tick **Required reviewers** and add yourself, so every signed build
   waits for your approval.)*
3. Under **Environment secrets** → **Add environment secret**, add these four:

   | Secret name | Value |
   |---|---|
   | `ANDROID_KEYSTORE_BASE64` | the key file as text (see below) |
   | `ANDROID_KEYSTORE_PASSWORD` | the keystore password |
   | `ANDROID_KEY_ALIAS` | `mth-release` |
   | `ANDROID_KEY_PASSWORD` | the same password again |

   To put the key file on the clipboard as text (nothing is shown on screen):
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("$env:USERPROFILE\Documents\MTH-signing\mth-release.jks")) | Set-Clipboard
   ```
   Paste it as the value of `ANDROID_KEYSTORE_BASE64`, save, then clear the clipboard:
   ```powershell
   Set-Clipboard -Value " "
   ```
4. Under **Environment variables** → **Add environment variable**:

   | Variable name | Value |
   |---|---|
   | `ANDROID_CERT_SHA256` | the SHA256 fingerprint from step 2 |

GitHub never shows a secret again after it is saved, and hides it in logs.

## 4. Build (only when approved)

GitHub → **Actions** → **Android release APK** → **Run workflow** → branch **main**. When it is
green, the run's **Artifacts** contain `ModernTalentHub-<version>.apk` and its `.sha256`
checksum. Artifacts are kept 7 days. This repository is public, so any signed-in GitHub user can
see the run, its log and its artifacts (the log never shows a secret).

The workflow stops with an error if: a secret is missing, the run is not on `main`, the APK is
not validly signed, it is signed with a different key than `ANDROID_CERT_SHA256`, or the package
ID or version differs from `android/app/build.gradle`.

## Versions

The version is set in `android/app/build.gradle` (`versionCode` and `versionName`). Every APK
given to users must have a **higher `versionCode`** than the previous one, or phones refuse to
install it as an update.

## The APK and the website

**The website no longer offers the APK.** Its only install option is the PWA: the **Install the app**
buttons and www.moderntalenthub.online/install (`lib/pwa.ts`). /download opens that page too.

The APK stays for people who already have it: the installed app keeps working, and `/download/android`
still redirects to the APK attached to a **GitHub Release** of this repository. The version, file, size
and checksum are set in `lib/android-app.ts`. Do not delete the releases, the workflows or the signing key.

To publish a version (each step needs approval):

1. Build it with the workflow (section 4) and download the artifact.
2. Check the file's SHA-256 matches the checksum the workflow printed.
3. GitHub → **Releases** → **Draft a new release** → tag `v<versionName>` on `main` → attach
   exactly that `ModernTalentHub-<versionName>.apk` (do not rename or rebuild it) → **Publish**.
4. Open the release file's link and confirm it downloads.
5. Only then update `lib/android-app.ts` (version, versionCode, fileName, sizeLabel, sha256,
   whatsNew), run the tests, merge, and deploy the website. Deploying before the release exists
   would make the update notice lead to a missing file.

## Updates for people who already have the app

The app shows the live website, so lessons, activities and website features reach it without any
update. Only changes to the app itself (icon, Android settings, plugins) need a new APK.

When `lib/android-app.ts` names a newer `versionCode` than the installed app, the app shows a
small notice: "A new version of the app is ready" with **Download update** (starts the
download in the phone's browser) and **Later** (hides it for that version). Installing the new APK over the
old one keeps the user's sign-in and settings, as long as it is signed with the same key and has
a higher `versionCode`.

Suggested message for parents, teachers and coaches when a new version is out:

> Modern Talent Hub app update (version X.Y.Z) is ready. Open the app and tap **Download
> update**, then tap **Install**. Only update from inside the app.
