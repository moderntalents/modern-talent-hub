"use client";

import { useId, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

const linkStyle =
  "keep-words inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-surface px-5 text-sm font-semibold text-ink transition-colors hover:border-brand-cyan-deep";

const noChange = () => () => {};
const canShare = () => typeof navigator.share === "function";

/**
 * "Share Profile" / "Share Activity" / "Share Lesson". Opens a panel that first says what the public will see, then offers
 * the link: copy, WhatsApp, Facebook, and the device's own share menu where there is one.
 */
export function ShareButton({
  label,
  url,
  title,
  visible,
  hidden,
  compact,
}: {
  label: "Share Profile" | "Share Activity" | "Share Lesson" | "Share Hub" | "Share Community" | "Share Item";
  url: string;
  title: string;
  /** What anyone with the link can see. */
  visible: string[];
  /** What the link never shows. */
  hidden: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const panelId = useId();
  const deviceShare = useSyncExternalStore(noChange, canShare, () => false);
  const message = `${title}\n${url}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNote("Link copied. You can paste it anywhere.");
    } catch {
      // Some in-app browsers block that: select the link, try the older way, and if that fails too it can be copied by hand.
      field.current?.focus();
      field.current?.select();
      setNote(
        document.execCommand("copy")
          ? "Link copied. You can paste it anywhere."
          : "Press and hold the link above (or right-click it on a computer), then choose Copy.",
      );
    }
  }

  async function share() {
    try {
      await navigator.share({ title, url });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) setNote("Sharing didn't open. Please use Copy Link.");
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div>
        <Button type="button" variant="outline" compact={compact} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 15V4M8 7.500 12 3.500l4 4M5 12v7h14v-7" />
          </svg>
          {label}
          <span className="sr-only">: {title}</span>
        </Button>
      </div>
      {open && (
        <div id={panelId}>
          <Card className="flex flex-col gap-4">
            <div className="text-sm">
              <p className="font-semibold">Anyone with this link can see, without logging in:</p>
              <ul className="mt-1 list-disc pl-5 text-ink-soft">
                {visible.map((v) => (
                  <li key={v} className="break-words">
                    {v}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-ink-soft">
                <strong className="text-ink">Never shown:</strong> {hidden}
              </p>
              <p className="mt-2 rounded-xl bg-warning-tint px-3 py-2 text-[var(--warning-text)]">
                Please check that what you wrote has no private details. Phone numbers and emails are hidden from visitors
                automatically, but addresses, class times and names are not.
              </p>
            </div>
            <input
              ref={field}
              readOnly
              value={url}
              aria-label="Your link"
              onFocus={(e) => e.target.select()}
              className="min-h-11 w-full rounded-xl border border-line bg-surface-2 px-3.5 text-sm"
            />
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={copy}>
                Copy Link
              </Button>
              <a className={linkStyle} target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(message)}`}>
                WhatsApp
              </a>
              <a className={linkStyle} target="_blank" rel="noopener noreferrer" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`}>
                Facebook
              </a>
              {deviceShare && (
                <Button type="button" variant="outline" onClick={share}>
                  More…
                </Button>
              )}
              <a className={linkStyle} target="_blank" rel="noopener noreferrer" href={url}>
                See what visitors see
              </a>
            </div>
            <p role="status" className="text-sm font-medium text-[var(--success-text)]">
              {note}
            </p>
            <p className="text-xs text-ink-faint">
              Instagram: links in captions can&apos;t be tapped, so put it in your bio, a story or a message.
            </p>
          </Card>
        </div>
      )}
    </div>
  );
}
