import { ErrorBanner } from "@/components/ui/EmptyState";

export function Notice({ message }: { message: { ok: boolean; text: string } | null }) {
  if (!message) return null;
  return message.ok ? (
    <p role="status" className="rounded-xl bg-success-tint px-4 py-3 text-sm font-medium text-[var(--success-text)]">{message.text}</p>
  ) : (
    <div role="alert"><ErrorBanner message={message.text} /></div>
  );
}
