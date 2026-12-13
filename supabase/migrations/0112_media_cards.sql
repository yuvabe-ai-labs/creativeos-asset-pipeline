-- Picture names and descriptions for the multishot writer (D619).
-- Spec: docs/superpowers/specs/2026-12-08-auto-image-mentions-design.md
--
-- media_cards: what a picture is (kind), a 2-5 word name and a one-line description, written once
-- per picture URL by a model looking at the picture. Keyed by URL like media_facts (0059) and
-- media_transcripts (0060): a stored file never changes, so its card never goes stale, and a node
-- whose picture changes points at a new URL and gets a new card. Not node data: the canvas autosave
-- upserts each node's whole `data`, so a card the server wrote there would be overwritten.

create table if not exists media_cards (
  url        text primary key,
  kind       text not null check (kind in ('person', 'product', 'place', 'storyboard', 'logo', 'style', 'scene')),
  name       text not null,
  about      text not null,
  model      text not null,
  created_at timestamptz not null default now()
);

-- The app reads and writes through the service-role client.
alter table media_cards enable row level security;
