import "server-only";
import { SITE_URL } from "@/lib/legal";

// The address that links in our emails point to. Reading it from one place
// (instead of the request's own origin) is what guarantees a live-site email can
// never carry someone to a Vercel preview / *.vercel.app URL, no matter which
// address the request happened to come from.
//
// The live address is SITE_URL in lib/legal.ts. Override with NEXT_PUBLIC_SITE_URL
// (e.g. http://localhost:3000 for local dev).
//
// Vercel Preview deployments (Staging) are the one exception. They use a different
// database, so a live-site link could never work and would send a Staging token to
// the live site. They always link to their own branch address instead.

function getPreviewUrl(): string {
  // Set by Vercel, never by the request. The branch address opens that branch's newest deployment.
  const host = process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL;
  if (!host || !/^[a-z0-9-]+\.vercel\.app$/.test(host)) {
    throw new Error("This preview's own address is unknown, so email links can't be built.");
  }
  return `https://${host}`;
}

export function getSiteUrl(): string {
  if (process.env.VERCEL_ENV === "preview") return getPreviewUrl();

  const raw = (process.env.NEXT_PUBLIC_SITE_URL || SITE_URL).trim();

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`NEXT_PUBLIC_SITE_URL is not a valid URL: "${raw}"`);
  }

  if (url.hostname.endsWith(".vercel.app")) {
    throw new Error(
      "NEXT_PUBLIC_SITE_URL points at a *.vercel.app address. Email links must use the public production domain.",
    );
  }
  if (url.protocol !== "https:" && url.hostname !== "localhost") {
    throw new Error("NEXT_PUBLIC_SITE_URL must be an https:// URL.");
  }

  return url.origin;
}
