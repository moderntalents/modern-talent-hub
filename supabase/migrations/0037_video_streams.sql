-- Better video playback: remembers which uploaded video has a copy at the video service (Bunny Stream), where
-- it is offered in several qualities. The uploaded file in Storage stays the original and is never changed.
--
-- A separate table, so nothing about lessons, activities, their files or who may open them changes. Only the
-- server reads or writes it: a student gets a short-lived link, made after the file itself was found to be theirs.
create table video_streams (
  id uuid primary key default gen_random_uuid(),
  bucket text not null check (bucket in ('lesson-materials', 'activity-materials')),
  storage_path text not null,
  provider_video_id uuid,
  -- sending: being copied · processing: the service is making the qualities · ready: can be watched
  -- failed: tried again later, a few times · deleting: the original is gone, so the copy must go too
  status text not null default 'sending' check (status in ('sending', 'processing', 'ready', 'failed', 'deleting')),
  attempts int not null default 1,
  width int,
  height int,
  duration_seconds int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (bucket, storage_path)
);

alter table video_streams enable row level security;
revoke all on video_streams from public, anon, authenticated;
grant select, insert, update, delete on video_streams to service_role;
