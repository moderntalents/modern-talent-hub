"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Badge, Card, Textarea } from "@/components/ui/Card";
import { Note, smallAction } from "@/components/hubs/Note";
import { ReportForm } from "@/components/hubs/ReportForm";
import { useAction } from "@/components/revision/manage/useAction";
import { postInHub, removePost } from "@/lib/hubs/actions";
import type { Discussion, HubMaterial, HubPost, HubSession } from "@/lib/hubs/rules";
import { StudentLiveCard } from "@/components/live/StudentLiveCard";
import { VideoPlayer } from "@/components/video/VideoPlayer";
import { effectiveLiveStatus, formatSchedule } from "@/lib/live/status";
import { isVideoFile } from "@/lib/uploads";
import { videoTitle } from "@/lib/video";

export function SessionList({ sessions, extra }: { sessions: HubSession[]; /** For the organiser. Without it, a live class shows its Join button. */ extra?: (s: HubSession) => React.ReactNode }) {
  if (sessions.length === 0) return <p className="text-sm text-ink-faint">No sessions planned yet.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {sessions.map((s) => (
        <li key={s.id} className="flex flex-col gap-2">
          <Card className="flex flex-col gap-1">
            <p className="font-semibold break-words">{s.title}</p>
            <p className="text-sm text-ink-soft">
              {formatSchedule(s.starts_at)} · {s.duration_minutes} min
            </p>
            {s.place && <p className="text-sm text-ink-soft break-words">📍 {s.place}</p>}
            {s.notes && <p className="whitespace-pre-line text-sm text-ink-soft break-words">{s.notes}</p>}
            {s.meeting_url && (
              <a href={s.meeting_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-cyan-deep">
                Open the online meeting
              </a>
            )}
            {extra?.(s)}
          </Card>
          {s.live && !extra && (
            <StudentLiveCard sessionId={s.live.id} status={effectiveLiveStatus(s.live)} scheduledLabel={formatSchedule(s.live.scheduled_at)} durationMinutes={s.live.duration_minutes} noun="session" />
          )}
        </li>
      ))}
    </ul>
  );
}

export function MaterialList({ materials, name, extra }: { materials: HubMaterial[]; name: string; extra?: (m: HubMaterial) => React.ReactNode }) {
  if (materials.length === 0) return <p className="text-sm text-ink-faint">No files or links yet.</p>;
  const videos = materials.filter((m) => m.storage_path && m.url && isVideoFile(m.file_type, m.storage_path));
  return (
    <ul className="flex flex-col gap-2">
      {materials.map((m) => (
        <li key={m.id} className="flex flex-col gap-2">
          {videos.includes(m) && <VideoPlayer src={m.url!} stream={m.stream} title={videoTitle(m.title, name, videos.indexOf(m), videos.length)} />}
          <Card className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 text-sm font-semibold break-words">{m.title}</p>
            <div className="flex items-center gap-3">
              {m.url && (
                <a href={m.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-cyan-deep">
                  {m.storage_path ? "Open file" : "Open link"}
                </a>
              )}
              {extra?.(m)}
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}

/** The group discussion. Everyone in it sees every message; there are no private messages between members. */
export function DiscussionBoard({ hubId, posts, discussion, manager = false, withUnder18s }: { hubId: string; posts: HubPost[]; discussion: Discussion; manager?: boolean; withUnder18s: boolean }) {
  const [text, setText] = useState("");
  const { run, pending, message } = useAction();
  if (discussion === "off") return <p className="text-sm text-ink-faint">The group discussion is switched off.</p>;
  const canWrite = manager || discussion === "members";
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-ink-faint">
        Everyone in the group can read this. Be kind, and never share your phone number, address, school or passwords.
        {withUnder18s && " Young people are here too."}
      </p>
      {canWrite ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const r = await postInHub(hubId, text);
              if (r.ok) setText("");
              return r;
            }, "Posted.");
          }}
        >
          <Textarea aria-label="Write to the group" placeholder="Write to the group…" maxLength={2000} required value={text} onChange={(e) => setText(e.target.value)} />
          <div>
            <Button type="submit" compact loading={pending}>
              Post
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-sm text-ink-soft">Only the organiser writes here.</p>
      )}
      <Note message={message} />
      {posts.length === 0 && <p className="text-sm text-ink-faint">No messages yet.</p>}
      <ul className="flex flex-col gap-2">
        {posts.map((p) => (
          <li key={p.id}>
            <Card className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold break-words">{p.author}</p>
                {p.by_organiser && <Badge tone="info">Organiser</Badge>}
                {p.hidden && <Badge tone="danger">{p.hidden === "reported" ? "Reported: hidden until an administrator looks" : "Removed"}</Badge>}
                <p className="text-xs text-ink-faint">{formatSchedule(p.at)}</p>
              </div>
              <p className="whitespace-pre-line text-sm text-ink-soft break-words">{p.body}</p>
              <div className="flex flex-wrap items-start gap-4">
                {(p.mine || (manager && p.hidden !== "removed")) && (
                  <button type="button" disabled={pending} className={smallAction} onClick={() => confirm("Remove this message?") && run(() => removePost(p.id), "Message removed.")}>
                    Remove
                  </button>
                )}
                {!p.mine && !p.hidden && <ReportForm hubId={hubId} postId={p.id} label="Report" />}
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
