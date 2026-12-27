// Works on both server and client. Turns the "video link" a teacher pastes into
// something a lesson page can actually play:
//   * YouTube / Vimeo page links -> an embeddable player URL (a plain <video>
//     tag cannot play those pages)
//   * anything else http(s)      -> treated as a direct video file link
// Embed URLs are rebuilt from a validated ID rather than reusing the pasted
// text, so a crafted link can't inject anything into the iframe.

export type VideoSource = { kind: "embed"; src: string } | { kind: "file"; src: string };

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

export function getVideoSource(raw: string | null | undefined): VideoSource | null {
  if (!raw) return null;

  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, "");

  // YouTube: watch?v=ID, youtu.be/ID, /shorts/ID, /embed/ID, /live/ID
  let youtubeId: string | null = null;
  if (host === "youtu.be") {
    youtubeId = url.pathname.split("/")[1] ?? null;
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] === "watch") youtubeId = url.searchParams.get("v");
    else if (["shorts", "embed", "live", "v"].includes(parts[0])) youtubeId = parts[1] ?? null;
  }
  if (youtubeId && YOUTUBE_ID.test(youtubeId)) {
    return { kind: "embed", src: `https://www.youtube-nocookie.com/embed/${youtubeId}` };
  }

  // Vimeo: vimeo.com/123456789 (optionally /hash for unlisted) or player.vimeo.com/video/123456789
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const match = url.pathname.match(/\/(?:video\/)?(\d{5,})(?:\/([a-f0-9]+))?/i);
    if (match) {
      const hash = match[2] ? `?h=${match[2]}` : "";
      return { kind: "embed", src: `https://player.vimeo.com/video/${match[1]}${hash}` };
    }
  }

  return { kind: "file", src: url.href };
}

// Names that a phone, camera or messaging app makes up, such as "YouCut_20260930_123818321.mp4".
const MADE_UP_NAME = /^(youcut|vid|video|img|pxl|mov|mvi|dsc|gopr|inshot|capcut|wa|whatsapp|snapchat|screen|screenrecorder|recording|record|trim|lv|\d+)?[\s\d_.()~:-]*(wa\d+|at|am|pm|video|recording|[\s\d_.()~:-])*$/i;

/** A heading for an uploaded video: the coach's own file name when it says something, else the lesson's title. */
export function videoTitle(fileName: string, parentTitle: string, index: number, count: number): string {
  const name = fileName.replace(/\.[a-z0-9]{2,4}$/i, "").trim();
  if (name && !MADE_UP_NAME.test(name)) return name.replace(/_+/g, " ").replace(/\s+/g, " ").trim();
  return count > 1 ? `${parentTitle} – video ${index + 1}` : parentTitle;
}

export function formatVideoTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const s = Math.floor(seconds);
  const pad = (n: number) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

/** What to tell a student when a video stops, from the browser's MediaError code. */
export function videoProblem(code: number | undefined): string {
  if (code === 2) return "The video stopped loading. Check your internet connection and try again.";
  if (code === 3) return "This video file seems to be damaged. Try again, and if it still stops, please tell your coach.";
  // 4: an expired link and a kind of file this device can't play look the same to the browser.
  return "This video couldn't be opened. Try again, and if it still doesn't work, please tell your coach.";
}

/** The moment shown as the preview picture. Videos often open on black or fade in, so not the very start. */
export function previewTime(duration: number): number {
  return Number.isFinite(duration) ? Math.min(5, duration / 10) : 0;
}

export type QualityLevel = { width: number; height: number; uri: string };
export type QualityOption = { level: number; lines: number; label: string };

const LINES = (l: { width: number; height: number }) => Math.min(l.width, l.height);

/**
 * The menu of real qualities, best first. `levels` are the versions that exist in the video's playlist. A version
 * larger than the original has no more detail, so it is left out rather than offered as "HD".
 */
export function qualityOptions(levels: QualityLevel[], source?: { width: number | null; height: number | null }): QualityOption[] {
  const all = levels.map((l, level) => {
    const lines = Number(/(?:^|\/)(\d{3,4})p\//.exec(l.uri)?.[1]) || LINES(l);
    const hd = lines >= 2160 ? " 4K" : lines >= 1080 && lines < 1440 ? " Full HD" : lines >= 720 && lines < 1080 ? " HD" : "";
    return { level, lines, label: `${lines}p${hd}` };
  });
  const max = source?.width && source.height ? LINES({ width: source.width, height: source.height }) * 1.05 : Infinity;
  const real = all.filter((o) => o.lines <= max);
  const seen = new Set<number>();
  return (real.length > 0 ? real : all)
    .sort((a, b) => b.lines - a.lines || b.level - a.level)
    .filter((o) => !seen.has(o.lines) && seen.add(o.lines));
}
