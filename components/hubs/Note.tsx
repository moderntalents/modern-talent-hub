/** What happened after a tap. */
export function Note({ message }: { message: { ok: boolean; text: string } | null }) {
  if (!message) return null;
  return (
    <p role="status" className={`text-sm font-medium break-words ${message.ok ? "text-[var(--success-text)]" : "text-[var(--danger-text)]"}`}>
      {message.text}
    </p>
  );
}

export const smallAction = "min-h-11 px-1 text-xs font-semibold text-ink-soft underline underline-offset-2 disabled:opacity-50";
