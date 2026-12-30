import type { Metadata, Viewport } from "next";
import { Archivo, DM_Sans, DM_Mono } from "next/font/google";
import { RegisterServiceWorker } from "@/components/RegisterServiceWorker";
import { NativeAuthListener } from "@/components/auth/NativeAuthListener";
import { AppUpdateNotice } from "@/components/AppUpdateNotice";
import { INSTALL_LISTENER } from "@/lib/pwa";
import "./globals.css";

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});
const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});
const dmMono = DM_Mono({
  variable: "--font-dm-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "Modern Talent Hub",
  description:
    "Modern Talent Hub (MTH) — a mobile-first Kenyan e-learning and talent development app for Student, Teacher and Admin roles.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icons/favicon-32.png",
    apple: "/icons/apple-touch-icon.png",
  },
  // iPhone and iPad: open from the home screen as an app, named like on Android.
  appleWebApp: { capable: true, title: "MTH", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#00a8f0",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${archivo.variable} ${dmSans.variable} ${dmMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-paper text-ink">
        <script dangerouslySetInnerHTML={{ __html: INSTALL_LISTENER }} />
        {children}
        <RegisterServiceWorker />
        {/* Android app only: finishes Google sign-in when the phone's browser returns to the app. */}
        <NativeAuthListener />
        {/* Android app only: offers the newer app version when one is available. */}
        <AppUpdateNotice />
      </body>
    </html>
  );
}
