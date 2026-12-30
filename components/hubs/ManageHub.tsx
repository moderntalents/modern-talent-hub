"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, LinkButton } from "@/components/ui/Button";
import { Badge, Card, Field, Input, Textarea } from "@/components/ui/Card";
import { TeacherLivePanel, type ParticipantRow } from "@/components/live/TeacherLivePanel";
import { StartConversationButton } from "@/components/messages/StartConversationButton";
import { DiscussionBoard, MaterialList, SessionList } from "@/components/hubs/HubInside";
import { HubCover } from "@/components/hubs/HubCard";
import { Note, smallAction } from "@/components/hubs/Note";
import { useAction } from "@/components/revision/manage/useAction";
import {
  addLink, decideMember, deleteSession, finishHubUpload, hubAction, prepareHubUpload, removeCover, removeMaterial, reviewHub, saveSessionForm,
} from "@/lib/hubs/actions";
import {
  HUB_BUCKET, MEMBER_LABEL, STATUS_LABEL, coverProblem, reviewWarnings, type HubManageView, type HubPerson, type HubSession,
} from "@/lib/hubs/rules";
import { effectiveLiveStatus, formatSchedule } from "@/lib/live/status";
import { createClient } from "@/lib/supabase/client";
import { validateUpload } from "@/lib/uploads";

/** Sends the file straight to private storage, then asks the server to check and keep it. */
async function upload(hubId: string, purpose: "cover" | "material", file: File) {
  const info = { name: file.name, size: file.size, type: file.type };
  const problem = (purpose === "cover" ? coverProblem(info) : null) ?? validateUpload(info);
  if (problem) return { ok: false, message: problem } as const;
  const start = await prepareHubUpload(hubId, purpose, info);
  if (!start.ok) return start;
  const { error } = await createClient().storage.from(HUB_BUCKET).uploadToSignedUrl(start.path, start.token, file, { contentType: file.type || undefined });
  if (error) return { ok: false, message: "The file couldn't be uploaded. Please try again." } as const;
  return finishHubUpload(hubId, purpose, start.path, info);
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="flex min-w-0 flex-col gap-3">
    <h2 className="font-head text-lg font-extrabold">{title}</h2>
    {children}
  </section>
);

export function StatusPanel({ hub, base }: { hub: HubManageView; base: string }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const { run, pending, message } = useAction();
  const shop = hub.kind === "shop";
  const status = STATUS_LABEL[hub.status];
  const act = (action: string, done: string) => run(() => hubAction(hub.id, action), done);
  const review = (decision: "approve" | "changes" | "suspend" | "restore", done: string) => run(() => reviewHub(hub.id, decision, note), done, () => {
    setNote("");
    router.refresh();
  });
  const words = {
    draft: hub.is_admin ? "Only you and other administrators can see this." : "Only you can see this. When it's ready, send it for approval.",
    pending: hub.approved ? "An administrator is checking your changes. People already in it keep their access." : "An administrator is checking it. You can still edit it.",
    published: shop ? "It's listed, and people can buy it." : "It's listed, and people can join.",
    closed: shop ? "People who bought it keep it. Nobody new can buy it." : "People in it keep their access. Nobody new can join.",
    suspended: `An administrator has suspended this. ${shop ? "Buyers" : "Members"} can't open it.`,
  }[hub.status];
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={status.tone}>{status.text}</Badge>
        <p className="text-sm text-ink-soft">{words}</p>
      </div>
      {hub.review_note && <p className="rounded-xl bg-warning-tint px-3 py-2 text-sm text-[var(--warning-text)] break-words">Note from the administrator: {hub.review_note}</p>}
      <div className="flex flex-wrap gap-2">
        {hub.status === "draft" && (
          <Button compact loading={pending} onClick={() => act("submit", hub.is_admin ? "Published." : "Sent for approval.")}>
            {hub.is_admin ? "Publish" : "Send for approval"}
          </Button>
        )}
        {(hub.status !== "suspended" || hub.is_admin) && (
          <LinkButton compact variant="outline" href={`${base}/${hub.id}/edit`}>
            Edit details
          </LinkButton>
        )}
        {hub.status === "published" && (
          <Button compact variant="outline" disabled={pending} onClick={() => act("close", "Saved.")}>
            {shop ? "Stop selling" : "Close to new people"}
          </Button>
        )}
        {hub.status === "closed" && (
          <Button compact loading={pending} onClick={() => act("reopen", "Open again.")}>
            {shop ? "Sell again" : "Open to new people"}
          </Button>
        )}
        {hub.status === "draft" && (
          <Button
            compact
            variant="outline"
            disabled={pending}
            onClick={() => confirm("Delete this draft? This can't be undone.") && run(() => hubAction(hub.id, "delete"), "Deleted.", () => {
              router.push(base);
              router.refresh();
            })}
          >
            Delete draft
          </Button>
        )}
      </div>
      {hub.is_admin && hub.status !== "draft" && (
        <div className="flex flex-col gap-3 border-t border-line pt-3">
          <p className="text-sm font-semibold">Administrator decision</p>
          {reviewWarnings(hub).map((w) => (
            <p key={w} className="rounded-xl bg-warning-tint px-3 py-2 text-sm text-[var(--warning-text)]">⚠️ {w}</p>
          ))}
          <Field label="Note to the organiser" htmlFor="review-note" hint="Needed when you ask for changes or suspend.">
            <Textarea id="review-note" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            {hub.status === "pending" && (
              <>
                <Button compact loading={pending} onClick={() => review("approve", "Approved. It's listed now.")}>Approve</Button>
                <Button compact variant="outline" disabled={pending} onClick={() => review("changes", "Sent back to the organiser.")}>Ask for changes</Button>
              </>
            )}
            {hub.status === "suspended" ? (
              <Button compact loading={pending} onClick={() => review("restore", "Restored.")}>Restore</Button>
            ) : (
              <Button compact variant="danger" disabled={pending} onClick={() => confirm("Suspend this? Everyone in it loses access until it is restored.") && review("suspend", "Suspended.")}>Suspend</Button>
            )}
          </div>
        </div>
      )}
      <Note message={message} />
    </Card>
  );
}

function Picture({ hub }: { hub: HubManageView }) {
  const input = useRef<HTMLInputElement>(null);
  const { run, pending, message } = useAction();
  return (
    <Section title="Picture">
      <Card className="flex flex-col gap-3">
        <HubCover hub={hub} className="h-36 w-full rounded-xl" />
        <input
          ref={input}
          type="file"
          aria-label="Choose a picture"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) run(() => upload(hub.id, "cover", file), "Picture saved.");
          }}
        />
        <p className="text-xs text-ink-faint">Everyone can see this picture, so don&apos;t use a photo that shows children&apos;s faces. JPG, PNG or WebP, up to 3 MB.</p>
        <div className="flex flex-wrap gap-2">
          <Button compact variant="outline" loading={pending} onClick={() => input.current?.click()}>
            {hub.cover_path ? "Change picture" : "Add a picture"}
          </Button>
          {hub.cover_path && <Button compact variant="ghost" disabled={pending} onClick={() => run(() => removeCover(hub.id), "Picture removed.")}>Remove</Button>}
        </div>
        <Note message={message} />
      </Card>
    </Section>
  );
}

function People({ hub, base }: { hub: HubManageView; base: string }) {
  const shop = hub.kind === "shop";
  const { run, pending, message } = useAction();
  const decide = (p: HubPerson, action: "accept" | "decline" | "remove" | "allow_again", done: string) => run(() => decideMember(p.id, action), done);
  const order = ["awaiting_organiser", "awaiting_payment", "active", "declined", "removed"];
  const people = [...hub.people].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  return (
    <Section title={`${shop ? "Buyers" : "People"} (${hub.members})`}>
      {hub.awaiting_guardian > 0 && (
        <p className="text-sm text-ink-soft">
          {hub.awaiting_guardian} {hub.awaiting_guardian === 1 ? "person is" : "people are"} waiting for a parent or guardian. You&apos;ll see their name once the answer is yes.
        </p>
      )}
      {people.length === 0 && <p className="text-sm text-ink-faint">{shop ? "Nobody has bought this yet." : "Nobody has joined yet."}</p>}
      <ul className="flex flex-col gap-2">
        {people.map((p) => (
          <li key={p.id}>
            <Card className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold break-words">{p.name}</p>
                <div className="mt-1 flex flex-wrap gap-2">
                  <Badge tone={MEMBER_LABEL[p.status].tone}>{shop && p.status === "active" ? (hub.price > 0 ? "Paid" : "Has it") : MEMBER_LABEL[p.status].text}</Badge>
                  {p.under_18 && <Badge tone="info">Under 18</Badge>}
                  {p.status === "active" && !p.paid_up && <Badge tone="warning">Payment ended</Badge>}
                </div>
                {p.delivery && <p className="mt-2 whitespace-pre-line text-sm break-words">📦 {p.delivery}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {p.message_id && base === "/teacher/hubs" && <StartConversationButton target={{ kind: "student", studentId: p.message_id }} label="Message" ariaLabel={`Message ${p.name}`} basePath="/teacher/messages" variant="outline" compact />}
                {p.status === "awaiting_organiser" && (
                  <>
                    <Button compact disabled={pending} aria-label={`Accept ${p.name}`} onClick={() => decide(p, "accept", hub.price > 0 ? "Accepted. They can pay now." : "Accepted.")}>Accept</Button>
                    <Button compact variant="outline" disabled={pending} aria-label={`Decline ${p.name}`} onClick={() => decide(p, "decline", "Declined.")}>Decline</Button>
                  </>
                )}
                {((p.status === "active" && !shop) || p.status === "awaiting_payment") && (
                  <Button compact variant="outline" disabled={pending} aria-label={`Remove ${p.name}`} onClick={() => confirm(`Remove ${p.name}? They lose access at once.${p.paid_up && hub.price > 0 ? " Money is not returned automatically." : ""}`) && decide(p, "remove", "Removed.")}>Remove</Button>
                )}
                {(p.status === "declined" || p.status === "removed") && (
                  <Button compact variant="ghost" disabled={pending} aria-label={`Let ${p.name} ask again`} onClick={() => decide(p, "allow_again", "They can ask to join again.")}>Let them ask again</Button>
                )}
              </div>
            </Card>
          </li>
        ))}
      </ul>
      <Note message={message} />
    </Section>
  );
}

/** An instant as the "YYYY-MM-DDTHH:mm" a datetime field needs, in Kenyan time like every time the app shows. */
const fieldTime = (iso: string) => new Date(Date.parse(iso) + 3 * 3600_000).toISOString().slice(0, 16);

function Sessions({ hub, joined }: { hub: HubManageView; joined: Record<string, ParticipantRow[]> | null }) {
  const [editing, setEditing] = useState<HubSession | "new" | null>(null);
  const { run, pending, message } = useAction();
  const router = useRouter();
  const s = editing === "new" ? null : editing;
  return (
    <Section title="Sessions">
      <p className="text-xs text-ink-faint">Only members see these, including the exact place and the online link. For under-18s, choose a public place and tell parents they are welcome to stay.</p>
      <SessionList
        sessions={hub.sessions}
        extra={(x) => (
          <>
          {x.live && joined && (
            <div className="mt-2">
              <TeacherLivePanel sessionId={x.live.id} status={effectiveLiveStatus(x.live)} scheduledLabel={formatSchedule(x.live.scheduled_at)} durationMinutes={x.live.duration_minutes} participants={joined[x.live.id] ?? []} noun="session" />
            </div>
          )}
          <div className="flex gap-4">
            <button type="button" className={smallAction} onClick={() => setEditing(x)}>Edit</button>
            <button type="button" className={smallAction} disabled={pending} onClick={() => confirm("Delete this session?") && run(() => deleteSession(hub.id, x.id), "Session deleted.")}>Delete</button>
          </div>
          </>
        )}
      />
      {editing ? (
        <Card>
          <form
            key={s?.id ?? "new"}
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              form.set("startsAt", `${form.get("startsAt")}:00+03:00`);
              run(() => saveSessionForm(hub.id, s?.id ?? null, form), "Session saved.", () => {
                setEditing(null);
                router.refresh();
              });
            }}
          >
            <Field label="Title" htmlFor="session-title"><Input id="session-title" name="title" required minLength={2} maxLength={120} defaultValue={s?.title} /></Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Date and time" htmlFor="session-at" hint="Kenyan time."><Input id="session-at" name="startsAt" type="datetime-local" required defaultValue={s ? fieldTime(s.starts_at) : ""} /></Field>
              <Field label="How long, in minutes" htmlFor="session-long"><Input id="session-long" name="duration" type="number" inputMode="numeric" min={10} max={1440} required defaultValue={s?.duration_minutes ?? 60} /></Field>
            </div>
            <Field label="Exact place (optional)" htmlFor="session-place"><Input id="session-place" name="place" maxLength={300} defaultValue={s?.place ?? ""} /></Field>
            <Field label="Online meeting link (optional)" htmlFor="session-link"><Input id="session-link" name="meetingUrl" type="url" maxLength={500} placeholder="https://" defaultValue={s?.meeting_url ?? ""} /></Field>
            {!hub.organiser.by_mth && (
              <label className="flex min-h-11 items-start gap-3 text-sm">
                <input type="checkbox" name="live" value="yes" defaultChecked={!!s?.live} className="mt-0.5 h-5 w-5 shrink-0" />
                <span>Hold it as a live video class in Modern Talent Hub. You start it here, and only members can join.</span>
              </label>
            )}
            <Field label="Notes (optional)" htmlFor="session-notes"><Textarea id="session-notes" name="notes" maxLength={1000} defaultValue={s?.notes ?? ""} /></Field>
            <div className="flex flex-wrap gap-2">
              <Button compact type="submit" loading={pending}>Save session</Button>
              <Button compact type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            </div>
          </form>
        </Card>
      ) : (
        <div><Button compact variant="outline" onClick={() => setEditing("new")}>Add a session</Button></div>
      )}
      <Note message={message} />
    </Section>
  );
}

function Materials({ hub }: { hub: HubManageView }) {
  const input = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const { run, pending, message } = useAction();
  const shop = hub.kind === "shop";
  return (
    <Section title={shop ? "The files you sell" : "Files and links"}>
      <p className="text-xs text-ink-faint">{shop ? (hub.physical ? "Optional for a printed book. " : "") + "Only people who have bought it can open these." : "Only members can open these."} Files up to 50 MB.</p>
      <MaterialList
        name={hub.title}
        materials={hub.materials}
        extra={(m) => (
          <button type="button" className={smallAction} disabled={pending} onClick={() => confirm(`Delete “${m.title}”?`) && run(() => removeMaterial(hub.id, m.id), "Deleted.")}>Delete</button>
        )}
      />
      <Card className="flex flex-col gap-3">
        <input
          ref={input}
          type="file"
          aria-label="Choose a file"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) run(() => upload(hub.id, "material", file), "File added.");
          }}
        />
        <div><Button compact variant="outline" loading={pending} onClick={() => input.current?.click()}>Upload a file</Button></div>
        {!shop && <form
          className="flex flex-col gap-3 border-t border-line pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const r = await addLink(hub.id, title, url);
              if (r.ok) {
                setTitle("");
                setUrl("");
              }
              return r;
            }, "Link added.");
          }}
        >
          <Field label="Link name" htmlFor="link-title"><Input id="link-title" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Web address" htmlFor="link-url"><Input id="link-url" type="url" required maxLength={500} placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
          <div><Button compact variant="outline" type="submit" disabled={pending}>Add the link</Button></div>
        </form>}
        <Note message={message} />
      </Card>
    </Section>
  );
}

/** `joined` holds who came to each live class; null for an administrator, who manages them from Admin → Live. */
export function ManageHub({ hub, base, joined }: { hub: HubManageView; base: string; joined: Record<string, ParticipantRow[]> | null }) {
  const shop = hub.kind === "shop";
  return (
    <>
      <People hub={hub} base={base} />
      {!shop && <Sessions hub={hub} joined={joined} />}
      <Materials hub={hub} />
      {!shop && <Section title="Group discussion">
        <DiscussionBoard hubId={hub.id} posts={hub.posts} discussion={hub.discussion} manager withUnder18s={hub.min_age < 18} />
      </Section>}
      <Picture hub={hub} />
      {hub.events && (
        <details className="rounded-[var(--radius-brand)] border border-line bg-surface p-4">
          <summary className="cursor-pointer text-sm font-semibold">Record of what happened (administrators only)</summary>
          <ul className="mt-3 flex flex-col gap-1 text-xs text-ink-soft">
            {hub.events.map((e, i) => (
              <li key={i} className="break-words">{formatSchedule(e.at)} · {e.who} · {e.action.replaceAll("_", " ")}{e.detail ? ` · ${e.detail}` : ""}</li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
