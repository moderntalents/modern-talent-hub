import Link from "next/link";
import { HubCard, hubGrid } from "@/components/hubs/HubCard";
import { Button } from "@/components/ui/Button";
import { Badge, Input } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { getSessionProfile } from "@/lib/auth";
import { HUB_KINDS, MEMBER_LABEL, type HubKind } from "@/lib/hubs/rules";
import { browseHubs, listCategories, myHubs } from "@/lib/hubs/service";
import { isUuid } from "@/lib/messages/rules";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const pill = (active: boolean) =>
  `inline-flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-xs font-semibold ${active ? "border-selected bg-selected text-on-selected" : "border-line bg-surface"}`;
const pillRow = "-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0";

/** Browse short courses, clubs and communities. The list holds only what is open to this person's age. */
export default async function HubsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const { user } = (await getSessionProfile())!;
  const admin = createAdminClient();
  const categories = (await listCategories(admin, user.id)).filter((c) => c.active);

  const category = isUuid(one(sp.category)) ? categories.find((c) => c.id === one(sp.category)) : undefined;
  const asked = one(sp.kind);
  const kind: HubKind | null = category?.kind ?? HUB_KINDS.find((k) => k === asked) ?? null;
  const search = one(sp.q).trim().slice(0, 80);
  const [hubs, mine] = await Promise.all([browseHubs(admin, user.id, { kind, category: category?.id, search }), myHubs(admin, user.id)]);

  const href = (o: { kind?: string | null; category?: string }) => {
    const q = new URLSearchParams();
    if (o.category) q.set("category", o.category);
    else if (o.kind) q.set("kind", o.kind);
    if (search) q.set("q", search);
    const text = q.toString();
    return `/student/hubs${text ? `?${text}` : ""}`;
  };
  const filtered = !!(kind || search);

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div>
        <h1 className="font-head text-xl font-extrabold">Hubs &amp; Communities</h1>
        <p className="text-sm text-ink-soft">Short courses, practical skills, clubs and groups for people who share an interest, and books and videos by our coaches.</p>
      </div>

      {mine.length > 0 && !filtered && (
        <section aria-labelledby="mine" className="flex min-w-0 flex-col gap-3">
          <h2 id="mine" className="font-head text-lg font-extrabold">Yours</h2>
          <div className={hubGrid}>
            {mine.map((h) => (
              <HubCard
                key={h.id}
                hub={h}
                href={`/student/hubs/${h.id}`}
                badge={h.member_status === "active" && !h.access ? <Badge tone="warning">Payment ended</Badge> : <Badge tone={MEMBER_LABEL[h.member_status].tone}>{h.kind === "shop" && h.member_status === "active" ? "Yours" : MEMBER_LABEL[h.member_status].text}</Badge>}
              />
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="find" className="flex min-w-0 flex-col gap-3">
        <h2 id="find" className="font-head text-lg font-extrabold">Find something new</h2>
        <form action="/student/hubs" className="flex gap-2">
          {category ? <input type="hidden" name="category" value={category.id} /> : kind && <input type="hidden" name="kind" value={kind} />}
          <Input name="q" type="search" aria-label="Search Hubs & Communities" placeholder="Search" maxLength={80} defaultValue={search} />
          <Button type="submit" compact variant="outline">Search</Button>
        </form>
        <nav className="flex flex-wrap gap-2" aria-label="Kind">
          <Link href={href({})} aria-current={!kind ? "page" : undefined} className={pill(!kind)}>Everything</Link>
          <Link href={href({ kind: "hub" })} aria-current={kind === "hub" ? "page" : undefined} className={pill(kind === "hub")}>Hubs: learn a skill</Link>
          <Link href={href({ kind: "community" })} aria-current={kind === "community" ? "page" : undefined} className={pill(kind === "community")}>Communities: meet people</Link>
          <Link href={href({ kind: "shop" })} aria-current={kind === "shop" ? "page" : undefined} className={pill(kind === "shop")}>Books and videos: buy</Link>
        </nav>
        {kind && (
          <nav className={pillRow} aria-label="Categories">
            {categories.filter((c) => c.kind === kind).map((c) => (
              <Link key={c.id} href={href({ category: c.id })} aria-current={category?.id === c.id ? "page" : undefined} className={pill(category?.id === c.id)}>
                {c.icon} {c.name}
              </Link>
            ))}
          </nav>
        )}
        {hubs.length === 0 ? (
          <EmptyState
            title={filtered ? "Nothing here yet" : "New hubs and communities are on the way"}
            description={filtered ? "Try another category or search. You only see what is open to your age." : "They appear here as soon as one that fits your age is ready."}
            action={filtered ? <Link href="/student/hubs" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-cyan-deep">Show everything</Link> : undefined}
          />
        ) : (
          <div className={hubGrid}>
            {hubs.map((h) => <HubCard key={h.id} hub={h} href={`/student/hubs/${h.id}`} />)}
          </div>
        )}
      </section>
    </div>
  );
}
