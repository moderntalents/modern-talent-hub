import Link from "next/link";

/** The top of the pages inside Games. */
export function GamesTop({ title, text }: { title: string; text?: string }) {
  return (
    <div>
      <Link href="/student/games" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-cyan-deep">← Games</Link>
      <h1 className="font-head text-xl font-extrabold">{title}</h1>
      {text && <p className="text-sm text-ink-soft">{text}</p>}
    </div>
  );
}
