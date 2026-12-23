import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { initialsOf } from "@/lib/directory/rules";
import { previewText } from "@/lib/share/rules";
import type { PublicPerson } from "@/lib/share/service";

// The picture WhatsApp, Facebook and others show with a shared link.
export const CARD_SIZE = { width: 1200, height: 630 };

/** The coach's photo as picture data, or null (→ initials). The picture maker can't draw WebP, and must never wait long. */
async function photoData(src: string | null): Promise<string | null> {
  if (!src || /\.webp(\?|$)/i.test(src)) return null;
  try {
    const res = await fetch(src, { signal: AbortSignal.timeout(4000) });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\/(jpeg|png)\b/.test(type)) return null;
    return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}

export async function shareCard({ eyebrow, title, line, person }: { eyebrow: string; title: string; line: string; person: PublicPerson }) {
  const [photo, logo] = await Promise.all([
    photoData(person.avatarSrc),
    readFile(join(process.cwd(), "public/icons/icon-192.png")),
  ]);
  const heading = previewText(title, 80);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#ffffff", color: "#0f1a24" }}>
        <div style={{ display: "flex", height: 16, background: "#00a8f0" }} />
        <div style={{ display: "flex", flex: 1, alignItems: "center", gap: 56, padding: "0 72px" }}>
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" width={280} height={280} style={{ borderRadius: 280, objectFit: "cover" }} />
          ) : (
            <div style={{ display: "flex", width: 280, height: 280, borderRadius: 280, alignItems: "center", justifyContent: "center", background: "#e3f1fa", color: "#075a82", fontSize: 112 }}>
              {initialsOf(person.name)}
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 20 }}>
            <div style={{ display: "flex", fontSize: 32, color: "#075a82" }}>{previewText(eyebrow, 60)}</div>
            <div style={{ display: "flex", fontSize: heading.length > 40 ? 56 : 72, lineHeight: 1.15, wordBreak: "break-word" }}>{heading}</div>
            <div style={{ display: "flex", fontSize: 34, color: "#4a5a68" }}>{previewText(line, 70)}</div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 20, padding: "0 72px 40px", fontSize: 30, color: "#4a5a68" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`data:image/png;base64,${logo.toString("base64")}`} alt="" width={64} height={64} />
          <div style={{ display: "flex" }}>Modern Talent Hub</div>
        </div>
      </div>
    ),
    // An hour at most, so an unpublished activity's picture isn't kept for long.
    { ...CARD_SIZE, headers: { "Cache-Control": "public, max-age=3600" } },
  );
}
