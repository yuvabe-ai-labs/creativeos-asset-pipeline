-- A reel's clip, finished (D723, D730): captions, and later transitions and an end card, laid over
-- one made clip. Spec: docs/superpowers/specs/2026-12-30-template-reels-finish-design.md
--
-- reel_clip_finishes: one row per clip version of a reel (a row of node_versions that a reel owns,
-- 0128). The clip itself is never changed: its address stays in node_versions.output, and the
-- finished file's address is `output` here.
--
-- A table of its own, not columns on node_versions: a finish has its own life (working, done,
-- failed, tried again, later stopped by the check and made again on a press) and holds what is
-- worked out once per clip (the heard words now; the cuts and where faces and the product are,
-- later). node_versions is the canvas's shared table and takes none of that.
--
--   status     working while it is listened to and made; done; failed (tried twice, or stuck).
--   steps      the lines shown while it works: [{ "key": "listen", "result": "48 words heard" }, …].
--   words      what was heard, [{ "text", "start", "end" }]. Null until listened; [] is a clip with
--              no voice. Kept so a second attempt, or a later finish, never pays to listen again.
--   output     the finished file. Null with status done: nothing was laid over (no voice).
--   run_token  the run that owns the row. A newer start replaces it, and the older run then writes nothing.
--
-- The browser never reads it: no policy, the server reads it with the service role, with the reel.

create table if not exists reel_clip_finishes (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references organizations(id),
  reel_id    uuid not null references template_reels(id) on delete cascade,
  version_id uuid not null unique references node_versions(id) on delete cascade,
  status     text not null default 'working' check (status in ('working', 'done', 'failed')),
  steps      jsonb not null default '[]',
  words      jsonb,
  output     text,
  error      text,
  run_token  uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists reel_clip_finishes_reel_idx on reel_clip_finishes (reel_id);
create index if not exists reel_clip_finishes_org_idx on reel_clip_finishes (org_id);

alter table reel_clip_finishes enable row level security;

notify pgrst, 'reload schema';
