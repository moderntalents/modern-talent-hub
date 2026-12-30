"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card, Field, Input, Select, Textarea } from "@/components/ui/Card";
import { Note } from "@/components/hubs/Note";
import { useAction } from "@/components/revision/manage/useAction";
import { saveHubForm } from "@/lib/hubs/actions";
import { AUDIENCES, HUB_BILLING, HUB_KINDS, KIND_NAME, type HubCategory, type HubKind, type HubManageView } from "@/lib/hubs/rules";

/** Create or edit. `base` is where the manage pages live: /teacher/hubs or /admin/hubs. */
export function HubForm({ categories, hub, base, canCharge }: { categories: HubCategory[]; hub?: HubManageView; base: string; canCharge: boolean }) {
  const router = useRouter();
  const [kind, setKind] = useState<HubKind>(hub?.kind ?? "hub");
  const [categoryId, setCategoryId] = useState(hub?.category_id ?? "");
  const [audience, setAudience] = useState<string>(hub?.audience ?? "");
  const [billing, setBilling] = useState<string>(hub?.billing ?? "free");
  const { run, pending, message } = useAction();
  const category = categories.find((c) => c.id === categoryId);
  const adultsOnly = (category?.min_age ?? 0) >= 18;
  const audiences = adultsOnly ? AUDIENCES.filter((a) => a.value === "adults" || a.value === "custom") : AUDIENCES;
  const shop = kind === "shop";
  const physical = shop && !!category?.physical;
  const live = hub?.status === "published" || hub?.status === "closed";

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        run(
          () => saveHubForm(hub?.id ?? null, form),
          (r) => (r.back_for_approval ? "Saved. An administrator will check the changes before it is listed again." : "Saved."),
          (r) => {
            router.push(`${base}/${r.id}${r.back_for_approval ? "?saved=approval" : ""}`);
            router.refresh();
          },
        );
      }}
    >
      {hub && <input type="hidden" name="kind" value={kind} />}
      <Card className="flex flex-col gap-4">
        {!hub && (
          <fieldset>
            <legend className="text-sm font-semibold">What do you want to list?</legend>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {HUB_KINDS.map((k) => (
                <label key={k} className={`flex min-h-11 cursor-pointer gap-3 rounded-xl border p-3 text-sm ${kind === k ? "border-brand-cyan-deep bg-[var(--info-tint)]" : "border-line"}`}>
                  <input
                    type="radio"
                    name="kind"
                    value={k}
                    checked={kind === k}
                    onChange={() => {
                      setKind(k);
                      setCategoryId("");
                      if (k === "shop" && billing !== "free") setBilling("one-time");
                    }}
                    className="mt-0.5 h-5 w-5 shrink-0"
                  />
                  <span>
                    <strong>{KIND_NAME[k]}</strong>
                    <span className="block text-xs text-ink-faint">{{ hub: "Structured learning or training, with a programme", community: "People with a shared interest who meet and talk", shop: "Something of yours that you want to sell" }[k]}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <Field label="Category" htmlFor="hub-category" hint="School tuition belongs in School Subjects, not here.">
          <Select id="hub-category" name="categoryId" required value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Choose…</option>
            {categories
              .filter((c) => c.kind === kind && (c.active || c.id === hub?.category_id))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
          </Select>
        </Field>
        {category?.requirements && <p className="rounded-xl bg-warning-tint px-3 py-2 text-sm text-[var(--warning-text)]">Everyone who joins must confirm: {category.requirements}</p>}
        <Field label="Title" htmlFor="hub-title">
          <Input id="hub-title" name="title" required minLength={3} maxLength={120} defaultValue={hub?.title} />
        </Field>
        <Field label="Short summary" htmlFor="hub-summary" hint="One or two sentences, shown on the card.">
          <Input id="hub-summary" name="summary" required minLength={10} maxLength={200} defaultValue={hub?.summary} />
        </Field>
        <Field label="Description" htmlFor="hub-description" hint="Needed before you can ask for approval (at least 30 characters).">
          <Textarea id="hub-description" name="description" maxLength={5000} rows={5} defaultValue={hub?.description ?? ""} />
        </Field>
        <Field label={physical ? "How the buyer gets it" : shop ? "What the buyer gets (optional)" : kind === "hub" ? "What people will learn (optional)" : "What you do together (optional)"} htmlFor="hub-outline" hint={physical ? "Collection or delivery: where, how long it takes, and who pays for delivery. The price below is all the buyer pays in the app." : undefined}>
          <Textarea id="hub-outline" name="outline" required={physical} maxLength={5000} rows={4} defaultValue={hub?.outline ?? ""} />
        </Field>
      </Card>

      <Card className="flex flex-col gap-4">
        <Field label="Who is it for?" htmlFor="hub-audience" hint={adultsOnly ? `${category?.name} is only for people aged ${category?.min_age} and over.` : shop ? "Only adults can buy. This says who it is suitable for." : "Under-18s always need their parent or guardian's yes to join."}>
          <Select id="hub-audience" name="audience" required value={audiences.some((a) => a.value === audience) ? audience : ""} onChange={(e) => setAudience(e.target.value)}>
            <option value="">Choose…</option>
            {audiences.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </Select>
        </Field>
        {audience === "custom" && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Youngest age" htmlFor="hub-min">
              <Input id="hub-min" name="minAge" type="number" inputMode="numeric" min={category?.min_age ?? 0} max={99} required defaultValue={hub?.audience === "custom" ? hub.own_min_age : ""} />
            </Field>
            <Field label="Oldest age (optional)" htmlFor="hub-max">
              <Input id="hub-max" name="maxAge" type="number" inputMode="numeric" min={0} max={110} defaultValue={hub?.audience === "custom" ? (hub.max_age ?? "") : ""} />
            </Field>
          </div>
        )}
        <Field label={shop ? "Anything to know before buying? (optional)" : "Other requirements (optional)"} htmlFor="hub-requirements" hint={shop ? "People confirm this before they buy." : "For example: bring your own laptop. People confirm this before they join."}>
          <Textarea id="hub-requirements" name="requirements" maxLength={1000} defaultValue={hub?.own_requirements ?? ""} />
        </Field>
        {!shop && (
        <Field label="How do people join?" htmlFor="hub-join">
          <Select id="hub-join" name="joinMode" defaultValue={hub?.join_mode ?? "approval"}>
            <option value="approval">I accept each person first</option>
            <option value="open">Anyone who meets the rules can join</option>
          </Select>
        </Field>
        )}
        {(!shop || physical) && (
        <Field label={shop ? "How many copies do you have? (optional)" : "Most people (optional)"} htmlFor="hub-capacity" hint="Leave empty for no limit.">
          <Input id="hub-capacity" name="capacity" type="number" inputMode="numeric" min={shop ? 1 : 2} max={5000} defaultValue={hub?.capacity ?? ""} />
        </Field>
        )}
        {!shop && (
        <Field label="Group discussion" htmlFor="hub-discussion">
          <Select id="hub-discussion" name="discussion" defaultValue={hub?.discussion ?? "members"}>
            <option value="members">Everyone in the group can write</option>
            <option value="organiser">Only I can write</option>
            <option value="off">No discussion</option>
          </Select>
        </Field>
        )}
      </Card>

      <Card className="flex flex-col gap-4">
        {!shop && (
        <>
        <Field label="Where do you meet?" htmlFor="hub-meeting">
          <Select id="hub-meeting" name="meetingMode" defaultValue={hub?.meeting_mode ?? "online"}>
            <option value="online">Online</option>
            <option value="in_person">In person</option>
            <option value="both">Online and in person</option>
          </Select>
        </Field>
        <Field label="Area (optional)" htmlFor="hub-area" hint="Only the area, such as “Westlands, Nairobi”. Put the exact place in a session, which only members see.">
          <Input id="hub-area" name="area" maxLength={120} defaultValue={hub?.area ?? ""} />
        </Field>
        <Field label="Usual days and times (optional)" htmlFor="hub-schedule" hint="For example: Saturdays, 10 am to 12 noon.">
          <Input id="hub-schedule" name="schedule" maxLength={300} defaultValue={hub?.schedule ?? ""} />
        </Field>
        </>
        )}
        {canCharge ? (
          <>
            <Field label="Payment" htmlFor="hub-billing" hint={`Payments use M-Pesa and your wallet, with the same split as your activities. ${shop ? "Each buyer pays once." : "People choose each time whether to pay again; nothing renews by itself."}`}>
              <Select id="hub-billing" name="billing" value={billing} onChange={(e) => setBilling(e.target.value)}>
                {HUB_BILLING.filter((b) => !shop || b.value === "free" || b.value === "one-time").map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.label}
                  </option>
                ))}
              </Select>
            </Field>
            {billing !== "free" && (
              <Field label="Price in KSh" htmlFor="hub-price">
                <Input id="hub-price" name="price" type="number" inputMode="numeric" min={1} max={250000} step={1} required defaultValue={hub?.price || ""} />
              </Field>
            )}
          </>
        ) : (
          <>
            <input type="hidden" name="billing" value="free" />
            <p className="text-sm text-ink-soft">Free. Listings by Modern Talent Hub can&apos;t charge, because payments go to a coach&apos;s wallet.</p>
          </>
        )}
      </Card>

      {shop && !hub && (
        <label className="flex min-h-11 items-start gap-3 text-sm">
          <input type="checkbox" name="rights" value="yes" required className="mt-0.5 h-5 w-5 shrink-0" />
          <span>I made this myself, or I have permission from its owner to sell it.</span>
        </label>
      )}
      {live && !hub?.is_admin && <p className="text-sm text-ink-soft">Changing the title, category, ages or requirements sends it back for approval. {shop ? "People who bought it" : "People already in it"} keep their access.</p>}
      <Note message={message} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={pending}>
          {hub ? "Save changes" : "Save as a draft"}
        </Button>
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
