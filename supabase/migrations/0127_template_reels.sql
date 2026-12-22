-- Reels made from a template: a reel and its shots (D692; sketches charged, D691).
-- Spec: docs/superpowers/specs/2026-12-22-template-reels-ideas-boards-design.md
--
-- template_reels: one ticked idea of one product, started when Next is pressed. The reels started
-- together share a batch_id and open as one page of up to three boards; `position` is the order
-- they were ticked in. A reel keeps the product's name and pictures and the concept's name as
-- they were at Next, so a later change to either never changes a reel already started.
--   idea:     { "id", "title", "angle": [{ "key", "name", "value" }], "place", "story" }; id is the
--             idea it was made from, so the same idea is never made into a second reel by mistake.
--   pictures: [{ "url" }], the product's pictures at Next.
-- status: writing (its script), drawing (its sketches), ready, failed.
--
-- A reel is never deleted by the app: removing sets removed_at, so the generations rows that
-- record what its sketches cost are kept (a real delete would cascade to them). A reel can't be
-- removed while it is writing or drawing, so no charge is ever in flight when it goes.
--
-- template_reel_shots: one row per shot, so two sketches finishing together never overwrite each
-- other, and a person's change to a shot's words never meets a sketch being saved.
--   details: the shot's words: { "label", "job", "begins", "camera", "light", "happens", "framing",
--            "movement", "product", "seconds", "sound", "line", "speaker" }. seconds is 0 until
--            the script is written.
--
-- generations.reel_id: a sketch's charge belongs to its reel.

create table if not exists template_reels (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references organizations(id),
  client_id      uuid not null,
  batch_id       uuid not null,
  position       int not null default 0,
  product_id     uuid not null references client_products(id),
  concept_id     uuid references template_concepts(id) on delete set null,
  product_name   text not null,
  concept_name   text not null,
  on_screen      text not null check (on_screen in ('person', 'hands', 'none')),
  sound          text not null check (sound in ('voice', 'music')),
  pictures       jsonb not null default '[]'::jsonb check (jsonb_typeof(pictures) = 'array'),
  idea           jsonb not null default '{}'::jsonb check (jsonb_typeof(idea) = 'object'),
  status         text not null default 'writing' check (status in ('writing', 'drawing', 'ready', 'failed')),
  error          text,
  trigger_run_id text,
  -- The reel's latest start. The run queued for a start carries it and does nothing when the reel
  -- has been started again since, so a reel is never drawn, and charged, by two runs.
  run_token      uuid,
  removed_at     timestamptz,
  removed_by     uuid references auth.users(id) on delete set null,
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  -- A reel can only belong to a client of its own agency (clients has unique (id, org_id), 0062).
  foreign key (client_id, org_id) references clients (id, org_id) on delete cascade
);

create index if not exists template_reels_client_idx on template_reels (client_id, created_at desc) where removed_at is null;
create index if not exists template_reels_org_idx on template_reels (org_id, created_at desc) where removed_at is null;
create index if not exists template_reels_batch_idx on template_reels (batch_id);
create index if not exists template_reels_product_idx on template_reels (product_id);
create index if not exists template_reels_concept_idx on template_reels (concept_id);
create index if not exists template_reels_created_by_idx on template_reels (created_by);
create index if not exists template_reels_removed_by_idx on template_reels (removed_by);

create table if not exists template_reel_shots (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references organizations(id),
  reel_id           uuid not null references template_reels(id) on delete cascade,
  position          int not null,
  details           jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  sketch_status     text not null default 'none' check (sketch_status in ('none', 'drawing', 'ready', 'failed')),
  sketch_url        text,
  sketch_error      text,
  sketch_started_at timestamptz,
  generation_id     uuid references generations(id) on delete set null,
  created_at        timestamptz not null default now(),
  unique (reel_id, position)
);

create index if not exists template_reel_shots_reel_idx on template_reel_shots (reel_id);
create index if not exists template_reel_shots_generation_idx on template_reel_shots (generation_id);
create index if not exists template_reel_shots_org_idx on template_reel_shots (org_id);

-- The app reads and writes both through the service-role client. No policies: default deny.
alter table template_reels enable row level security;
alter table template_reel_shots enable row level security;

-- A generation can belong to a reel (its sketches).
alter table generations add column if not exists reel_id uuid references template_reels(id) on delete cascade;
create index if not exists generations_reel_id_idx on generations (reel_id);
alter table generations drop constraint if exists generations_owner_check;
alter table generations
  add constraint generations_owner_check
  check (node_id is not null or avatar_id is not null or script_id is not null or reel_id is not null or record_only);

-- What each reel has really been charged: its succeeded generations, summed here so the answer is
-- one row per reel however many sketches were drawn (a plain read is cut at the API's row limit).
create or replace function template_reel_credits(p_reel_ids uuid[])
returns table (reel_id uuid, credits numeric)
language sql
stable
security definer
set search_path = public
as $$
  select g.reel_id, sum(g.credits_charged) as credits
    from generations g
   where g.reel_id = any(p_reel_ids)
     and g.status = 'succeeded'
     and g.credits_charged is not null
   group by g.reel_id
$$;

revoke all on function template_reel_credits(uuid[]) from public, anon, authenticated;
grant execute on function template_reel_credits(uuid[]) to service_role;

notify pgrst, 'reload schema';
