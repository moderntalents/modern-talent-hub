"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Badge, Card, Field, Input, Select, Textarea } from "@/components/ui/Card";
import { Note, smallAction } from "@/components/hubs/Note";
import { useAction } from "@/components/revision/manage/useAction";
import { resolveReport, saveCategory } from "@/lib/hubs/actions";
import { HUB_KINDS, KIND_NAME, REPORT_REASONS, type HubCategory, type HubReport } from "@/lib/hubs/rules";
import { formatSchedule } from "@/lib/live/status";

export function Reports({ reports }: { reports: HubReport[] }) {
  const { run, pending, message } = useAction();
  const decide = (r: HubReport, outcome: "no_action" | "post_removed" | "hub_suspended", done: string) => run(() => resolveReport(r.id, outcome), done);
  return (
    <div className="flex flex-col gap-3">
      <Note message={message} />
      {reports.length === 0 && <p className="text-sm text-ink-faint">No reports waiting.</p>}
      {reports.map((r) => (
        <Card key={r.id} className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="danger">{REPORT_REASONS[r.reason]}</Badge>
            <p className="text-xs text-ink-faint">
              {formatSchedule(r.at)} · reported by {r.reporter}
            </p>
          </div>
          <Link href={`/admin/hubs/${r.hub_id}`} className="font-semibold text-brand-cyan-deep break-words">
            {r.hub}
          </Link>
          {r.post !== null && (
            <blockquote className="border-l-4 border-line pl-3 text-sm break-words">
              <span className="font-semibold">{r.post_author}:</span> {r.post}
            </blockquote>
          )}
          {r.details && <p className="text-sm text-ink-soft break-words">“{r.details}”</p>}
          <div className="flex flex-wrap gap-2">
            <Button compact variant="outline" disabled={pending} onClick={() => decide(r, "no_action", r.post === null ? "Closed." : "Closed. The message shows again.")}>Nothing wrong</Button>
            {r.post !== null && <Button compact disabled={pending} onClick={() => decide(r, "post_removed", "Message removed.")}>Remove the message</Button>}
            <Button compact variant="danger" disabled={pending} onClick={() => confirm("Suspend the whole listing? Everyone in it loses access until you restore it.") && decide(r, "hub_suspended", "Suspended.")}>Suspend the listing</Button>
          </div>
        </Card>
      ))}
    </div>
  );
}

export function Categories({ categories }: { categories: HubCategory[] }) {
  const [editing, setEditing] = useState<HubCategory | "new" | null>(null);
  const { run, pending, message } = useAction();
  const router = useRouter();
  const c = editing === "new" ? null : editing;
  return (
    <div className="flex flex-col gap-3">
      <Note message={message} />
      {editing ? (
        <Card>
          <form
            key={c?.id ?? "new"}
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              run(() => saveCategory(c?.id ?? null, form), "Category saved.", () => {
                setEditing(null);
                router.refresh();
              });
            }}
          >
            {!c && (
              <Field label="What kind?" htmlFor="cat-kind">
                <Select id="cat-kind" name="kind" required defaultValue="">
                  <option value="">Choose…</option>
                  <option value="hub">Hub (structured learning)</option>
                  <option value="community">Community (shared interest)</option>
                  <option value="shop">For sale: files that open in the app</option>
                  <option value="shop_physical">For sale: things the seller hands over or sends</option>
                </Select>
              </Field>
            )}
            <Field label="Name" htmlFor="cat-name"><Input id="cat-name" name="name" required minLength={2} maxLength={60} defaultValue={c?.name} /></Field>
            <Field label="Symbol (one emoji)" htmlFor="cat-icon"><Input id="cat-icon" name="icon" maxLength={8} defaultValue={c?.icon} /></Field>
            <Field label="Youngest age" htmlFor="cat-age" hint={c?.driving ? "Driving instruction can't go below 18." : "0 means no limit. This applies at once to everything in the category."}>
              <Input id="cat-age" name="minAge" type="number" inputMode="numeric" min={c?.driving ? 18 : 0} max={99} defaultValue={c?.min_age ?? 0} />
            </Field>
            <Field label="Requirements everyone must confirm (optional)" htmlFor="cat-req"><Textarea id="cat-req" name="requirements" maxLength={1000} defaultValue={c?.requirements ?? ""} /></Field>
            {c && (
              <Field label="In use?" htmlFor="cat-active" hint="Hiding a category takes its listings off the lists. People already in them keep their access.">
                <Select id="cat-active" name="active" defaultValue={c.active ? "yes" : "no"}>
                  <option value="yes">Yes</option>
                  <option value="no">No, hide it</option>
                </Select>
              </Field>
            )}
            <div className="flex flex-wrap gap-2">
              <Button compact type="submit" loading={pending}>Save category</Button>
              <Button compact type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            </div>
          </form>
        </Card>
      ) : (
        <div><Button compact variant="outline" onClick={() => setEditing("new")}>Add a category</Button></div>
      )}
      {HUB_KINDS.map((kind) => (
        <div key={kind} className="flex flex-col gap-2">
          <h3 className="font-head text-sm font-bold">{{ hub: "Hubs", community: "Communities", shop: "Books and videos for sale" }[kind]}</h3>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {categories.filter((x) => x.kind === kind).map((x) => (
              <li key={x.id} className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-1">
                <span className="min-w-0 text-sm break-words">
                  {x.icon} {x.name}
                  <span className="text-xs text-ink-faint">
                    {x.min_age > 0 ? ` · ${x.min_age}+` : ""} · {x.used} {x.used === 1 ? "listing" : "listings"}{x.active ? "" : " · hidden"}
                  </span>
                </span>
                <button type="button" className={smallAction} aria-label={`Edit ${x.name} (${KIND_NAME[x.kind]})`} onClick={() => setEditing(x)}>Edit</button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
