-- The check on a reel's captions, and a reel's finish settings (D732).
-- Spec: docs/superpowers/specs/2026-12-30-template-reels-finish-design.md ("The check").
--
-- reel_clip_finishes (0130) gains a fourth state and what the check found:
--   status   'stopped': the check found something the script does not say, before the file was
--            made. The heard words are kept, so every way out is free.
--   faults   what stopped it: [{ "key": "not-in-script" | "past-the-end", "text": "…" }].
--            They stay on a finish a person kept anyway.
--   notes    what was let through and said: [{ "key": "too-brief", "text": "…" }].
--   kept     a person pressed "Keep it anyway": the file was made with the faults in it.
--   as_made  why nothing was laid over the clip: 'no-voice', or 'captions-off' (the reel's setting).
--            Null on a finish that has, or will have, a file.
--
-- Columns, not a table: each is one value of one finish.
--
-- template_reels gains finish_settings: what a person chose for the reel's finish. This part reads
-- only { "captions": "off" }; the style, placement and end card are added to the same column later.
-- One value per reel, so a column.

alter table reel_clip_finishes
  add column if not exists faults  jsonb not null default '[]',
  add column if not exists notes   jsonb not null default '[]',
  add column if not exists kept    boolean not null default false,
  add column if not exists as_made text;

alter table reel_clip_finishes drop constraint if exists reel_clip_finishes_status_check;
alter table reel_clip_finishes add constraint reel_clip_finishes_status_check
  check (status in ('working', 'done', 'failed', 'stopped'));

alter table reel_clip_finishes drop constraint if exists reel_clip_finishes_as_made_check;
alter table reel_clip_finishes add constraint reel_clip_finishes_as_made_check
  check (as_made in ('no-voice', 'captions-off'));

-- Until now "done with no file" could only mean the clip had no voice.
update reel_clip_finishes
   set as_made = 'no-voice'
 where status = 'done' and output is null and as_made is null;

alter table template_reels add column if not exists finish_settings jsonb not null default '{}';

notify pgrst, 'reload schema';
