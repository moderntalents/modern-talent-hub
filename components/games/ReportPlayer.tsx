"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Select, Textarea } from "@/components/ui/Card";
import { REPORT_REASONS, type Player } from "@/lib/games/rules";
import type { Answer } from "@/components/games/useRoom";

/** Reports a player to the administrators, and blocks them if wanted. The other player is never told. */
export function ReportPlayer({ players, ask }: { players: Player[]; ask: (body: object) => Promise<Answer> }) {
  const [open, setOpen] = useState(false);
  const [player, setPlayer] = useState("");
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [block, setBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  if (players.length === 0) return null;
  if (message?.ok) return <p role="status" className="text-sm text-[var(--success-text)]">{message.text}</p>;
  if (!open) return <button type="button" className="min-h-11 self-start text-xs font-semibold text-ink-soft underline underline-offset-2" onClick={() => setOpen(true)}>🚩 Report or block a player</button>;
  const who = player || (players.length === 1 ? players[0].id : "");
  return (
    <form className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      const r = await ask({ type: "report", player: who, reason, details, block });
      setBusy(false);
      setMessage(r.ok ? { ok: true, text: `Thank you. Our administrators will look at this.${block ? " You won't be put in a room with this player again." : ""}` } : { ok: false, text: r.message ?? "Please try again." });
    }}>
      {players.length > 1 && (
        <Field label="Which player?" htmlFor="report-who">
          <Select id="report-who" required value={player} onChange={(e) => setPlayer(e.target.value)}>
            <option value="">Choose…</option>
            {players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
      )}
      <Field label={players.length === 1 ? `What did ${players[0].name} do?` : "What is wrong?"} htmlFor="report-why">
        <Select id="report-why" required value={reason} onChange={(e) => setReason(e.target.value)}>
          <option value="">Choose…</option>
          {Object.entries(REPORT_REASONS).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </Select>
      </Field>
      <Field label="Anything else we should know? (optional)" htmlFor="report-more" hint="Only Modern Talent Hub administrators see this. If someone is in danger now, tell an adult you trust or call 116 (Childline Kenya).">
        <Textarea id="report-more" maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
      </Field>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={block} onChange={(e) => setBlock(e.target.checked)} /> Also block this player, so we are never in a room together again</label>
      {message && <p role="alert" className="text-sm text-[var(--danger-text)]">{message.text}</p>}
      <div className="flex flex-wrap gap-2">
        <Button compact type="submit" loading={busy}>Send report</Button>
        <Button compact type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}
