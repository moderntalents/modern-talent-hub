import { NextResponse } from "next/server";
import { ANDROID_RELEASE } from "@/lib/android-app";

// www.moderntalenthub.online/download/android → the current signed APK.
// A temporary (302) redirect, never cached, so changing the version in lib/android-app.ts is all
// it takes to send everyone to the new file.
export const dynamic = "force-dynamic";

export function GET() {
  const res = NextResponse.redirect(ANDROID_RELEASE.downloadUrl, 302);
  res.headers.set("Cache-Control", "no-store");
  return res;
}
