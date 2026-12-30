import { Avatar } from "@/components/ui/Avatar";
import { Badge, Card } from "@/components/ui/Card";
import { HubCover } from "@/components/hubs/HubCard";
import { KIND_NAME, MEETING_LABEL, agesLabel, hubPrice, type HubDetails } from "@/lib/hubs/rules";

type About = Omit<HubDetails, "schedule" | "area" | "members" | "capacity" | "status" | "category_id" | "discussion" | "join_mode"> &
  Partial<Pick<HubDetails, "schedule" | "area" | "members" | "capacity" | "join_mode">>;

const Block = ({ title, children }: { title: string; children: string }) => (
  <section>
    <h2 className="font-head text-base font-bold">{title}</h2>
    <p className="mt-1 whitespace-pre-line break-words text-sm text-ink-soft">{children}</p>
  </section>
);

/** What anyone deciding whether to join reads: the student page, the shared page and the guardian's page all use it. */
export function HubAbout({ hub, heading = "h1" }: { hub: About; heading?: "h1" | "h2" }) {
  const Title = heading;
  const shop = hub.kind === "shop";
  const left = hub.capacity && hub.members !== undefined ? Math.max(0, hub.capacity - hub.members) : null;
  const facts: [string, string | null | undefined][] = shop ? [
    ["Suitable for", agesLabel(hub)],
    ["Price", hubPrice(hub)],
    ["How you get it", hub.physical ? "Collection or delivery: see below" : "It opens here in the app, for you only"],
    ["Copies left", left === null ? null : String(left)],
  ] : [
    ["Who it's for", agesLabel(hub)],
    ["Price", hubPrice(hub)],
    ["Meets", MEETING_LABEL[hub.meeting_mode]],
    ["Usual times", hub.schedule],
    ["Area", hub.area],
    ["Members", hub.members === undefined ? null : hub.capacity ? `${hub.members} of ${hub.capacity} places` : String(hub.members)],
  ];
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <HubCover hub={hub} className="h-40 w-full rounded-[var(--radius-brand)] sm:h-56" />
      <div>
        <div className="flex flex-wrap gap-2">
          {!shop && <Badge tone="info">{KIND_NAME[hub.kind]}</Badge>}
          <Badge tone="info">{hub.category}</Badge>
        </div>
        <Title className="mt-2 font-head text-xl font-extrabold break-words">{hub.title}</Title>
        <p className="mt-1 text-sm text-ink-soft break-words">{hub.summary}</p>
      </div>
      <Card>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {facts.map(([name, value]) =>
            value ? (
              <div key={name} className="min-w-0">
                <dt className="text-xs text-ink-faint">{name}</dt>
                <dd className="text-sm font-semibold break-words">{value}</dd>
              </div>
            ) : null,
          )}
        </dl>
      </Card>
      <div className="flex items-center gap-3">
        <Avatar name={hub.organiser.name} src={hub.organiser.avatar_url} size="md" />
        <div className="min-w-0">
          <p className="text-xs text-ink-faint">{shop ? "Seller" : "Organiser"}</p>
          <p className="font-semibold break-words">{hub.organiser.name}</p>
          {hub.organiser.specialty && <p className="text-xs text-ink-faint break-words">{hub.organiser.specialty}</p>}
        </div>
      </div>
      {hub.requirements && (
        <div className="rounded-xl bg-warning-tint px-4 py-3 text-sm text-[var(--warning-text)]">
          <p className="font-semibold">{shop ? "Before you buy" : "Before you join"}</p>
          <p className="mt-1 whitespace-pre-line break-words">{hub.requirements}</p>
        </div>
      )}
      {hub.description && <Block title="About">{hub.description}</Block>}
      {hub.outline && <Block title={shop ? (hub.physical ? "How you get it" : "What you get") : hub.kind === "hub" ? "What you'll learn" : "What we do"}>{hub.outline}</Block>}
    </div>
  );
}
