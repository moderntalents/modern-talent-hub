import { redirect } from "next/navigation";
import { INSTALL_PAGE } from "@/lib/pwa";

// The address people were given for the Android app. The website now offers only the install without
// a file. /download/android still gives the APK to phones that already have it (AppUpdateNotice).
export default function DownloadPage() {
  redirect(INSTALL_PAGE);
}
