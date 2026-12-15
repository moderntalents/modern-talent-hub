"use client";

import { useState } from "react";
import { Button, LinkButton } from "@/components/ui/Button";
import { noticeCookie, type NoticeText } from "@/lib/progress/notice";

export function DismissibleNotice({ title, paragraphs, cookieName }: NoticeText & { cookieName: string }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;

  function close() {
    document.cookie = noticeCookie(cookieName);
    setOpen(false);
  }

  return (
    <section
      aria-labelledby="progress-notice-title"
      className="flex flex-col gap-2 rounded-[var(--radius-brand)] border border-line bg-[var(--info-tint)] p-4"
    >
      <h2 id="progress-notice-title" className="font-head text-base font-extrabold">
        {title}
      </h2>
      {paragraphs.map((text) => (
        <p key={text} className="text-sm leading-relaxed">
          {text}
        </p>
      ))}
      <div className="mt-1 flex flex-wrap gap-2">
        <Button onClick={close}>Got it</Button>
        <LinkButton href="/privacy" variant="outline">
          Read the Privacy Policy
        </LinkButton>
      </div>
    </section>
  );
}
