import "server-only";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionProfile } from "@/lib/auth";
import { getParticipantRows } from "@/lib/live/queries";
import { HubCard, hubGrid } from "@/components/hubs/HubCard";
import { HubForm } from "@/components/hubs/HubForm";
import { ManageHub, StatusPanel } from "@/components/hubs/ManageHub";
import { ShareButton } from "@/components/share/ShareButton";
import { Badge } from "@/components/ui/Card";
import { KIND_NAME, STATUS_LABEL, type HubCard as Hub } from "@/lib/hubs/rules";
import { listCategories, manageHub } from "@/lib/hubs/service";
import { hubPath } from "@/lib/share/rules";
import { getSiteUrl } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";

// The organiser's pages, used by coaches (/teacher/hubs) and administrators (/admin/hubs). The database decides who may
// open which hub: a coach only their own, an administrator every one.

const Back = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <Link href={href} className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-brand-cyan-deep">
    ← {children}
  </Link>
);

export function ManagedGrid({ hubs, base }: { hubs: (Hub & { waiting?: number })[]; base: string }) {
  return (
    <div className={hubGrid}>
      {hubs.map((h) => (
        <HubCard
          key={h.id}
          hub={h}
          href={`${base}/${h.id}`}
          badge={
            <>
              <Badge tone={STATUS_LABEL[h.status].tone}>{STATUS_LABEL[h.status].text}</Badge>
              {!!h.waiting && <Badge tone="warning">{h.waiting} asking to join</Badge>}
            </>
          }
        />
      ))}
    </div>
  );
}

export async function NewHubPage({ base }: { base: string }) {
  const session = await getSessionProfile();
  const categories = await listCategories(createAdminClient(), session!.user.id);
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <Back href={base}>Hubs &amp; Communities</Back>
      <h1 className="font-head text-xl font-extrabold">New listing</h1>
      <HubForm categories={categories.filter((c) => c.active)} base={base} canCharge={session!.profile.role === "teacher"} />
    </div>
  );
}

export async function EditHubPage({ base, hubId }: { base: string; hubId: string }) {
  const session = await getSessionProfile();
  const admin = createAdminClient();
  const [hub, categories] = await Promise.all([manageHub(admin, session!.user.id, hubId), listCategories(admin, session!.user.id)]);
  if (!hub) notFound();
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <Back href={`${base}/${hub.id}`}>{hub.title}</Back>
      <h1 className="font-head text-xl font-extrabold">Edit details</h1>
      <HubForm categories={categories} hub={hub} base={base} canCharge={!hub.organiser.by_mth} />
    </div>
  );
}

export async function ManageHubPage({ base, hubId, saved }: { base: string; hubId: string; saved?: string }) {
  const session = await getSessionProfile();
  const hub = await manageHub(createAdminClient(), session!.user.id, hubId);
  if (!hub) notFound();
  const shop = hub.kind === "shop";
  const mine = hub.organiser.id === session!.user.id && session!.profile.role === "teacher";
  const joined = mine ? Object.fromEntries(await Promise.all(hub.sessions.flatMap((s) => (s.live ? [s.live.id] : [])).map(async (id) => [id, await getParticipantRows(id)] as const))) : null;
  return (
    <div className="flex max-w-3xl min-w-0 flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Back href={base}>Hubs &amp; Communities</Back>
        <p className="text-xs text-ink-faint">
          {KIND_NAME[hub.kind]} · {hub.category} · by {hub.organiser.name}
        </p>
        <h1 className="font-head text-xl font-extrabold break-words">{hub.title}</h1>
        <p className="text-sm text-ink-soft break-words">{hub.summary}</p>
      </div>
      {saved === "approval" && (
        <p role="status" className="rounded-xl bg-success-tint px-4 py-3 text-sm text-[var(--success-text)]">Saved. An administrator will check the changes before new people can join.</p>
      )}
      <StatusPanel hub={hub} base={base} />
      {hub.status === "published" && (
        <ShareButton
          label={shop ? "Share Item" : hub.kind === "hub" ? "Share Hub" : "Share Community"}
          url={`${getSiteUrl()}${hubPath(hub.id)}`}
          title={hub.title}
          visible={["The title, picture, summary, description and programme", "Ages, requirements and price", `The ${shop ? "seller" : "organiser"}'s name and photo`]}
          hidden={shop ? "buyers, how many were sold and the files themselves." : "members, how many there are, times, places, sessions, files, links and the group discussion."}
        />
      )}
      {base === "/admin/hubs" && hub.description && (
        <section>
          <h2 className="font-head text-lg font-extrabold">What people read</h2>
          <p className="mt-1 whitespace-pre-line text-sm text-ink-soft break-words">{[hub.description, hub.outline, hub.requirements].filter(Boolean).join("\n\n")}</p>
        </section>
      )}
      <ManageHub hub={hub} base={base} joined={joined} />
    </div>
  );
}
