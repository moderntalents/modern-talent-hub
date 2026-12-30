import Link from "next/link";
import { Badge, Card } from "@/components/ui/Card";
import { KIND_NAME, MEETING_LABEL, agesLabel, hubPrice, type HubCard as Hub } from "@/lib/hubs/rules";

/** The hub's picture, or its category's symbol on the Modern Talent Hub tint, so every card has the same shape. */
export function HubCover({ hub, className }: { hub: Pick<Hub, "cover_url" | "icon">; className: string }) {
  return hub.cover_url ? (
    // eslint-disable-next-line @next/next/no-img-element -- a private file behind a short-lived link
    <img src={hub.cover_url} alt="" loading="lazy" className={`${className} object-cover`} />
  ) : (
    <div aria-hidden="true" className={`${className} flex items-center justify-center bg-[var(--info-tint)] text-5xl`}>
      {hub.icon}
    </div>
  );
}

export function HubCard({ hub, href, badge }: { hub: Hub; href: string; badge?: React.ReactNode }) {
  return (
    <Link href={href} className="block h-full min-w-0">
      <Card className="flex h-full flex-col overflow-hidden !p-0 hover:border-brand-cyan-deep">
        <HubCover hub={hub} className="h-32 w-full" />
        <div className="flex min-w-0 flex-1 flex-col gap-2 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info">{hub.category}</Badge>
            {badge}
          </div>
          <h3 className="font-head text-base font-bold break-words">{hub.title}</h3>
          <p className="text-sm text-ink-soft break-words">{hub.summary}</p>
          <p className="mt-auto text-xs text-ink-faint break-words">
            {hub.kind === "shop"
              ? `${agesLabel(hub)} · ${hub.physical ? "Collection or delivery" : "Opens in the app"}`
              : `${KIND_NAME[hub.kind]} · ${agesLabel(hub)} · ${MEETING_LABEL[hub.meeting_mode]}`}
          </p>
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 truncate text-xs text-ink-faint">by {hub.organiser.name}</p>
            <p className="keep-words shrink-0 text-sm font-bold">{hubPrice(hub)}</p>
          </div>
        </div>
      </Card>
    </Link>
  );
}

export const hubGrid = "grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3";
