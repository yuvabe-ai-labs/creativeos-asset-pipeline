-- The check on a reel's captions (D732).
-- Spec: docs/superpowers/specs/2026-12-30-template-reels-finish-design.md ("The check").
--
-- reel_clip_finishes (0130) gains what the check found on a finished reel:
--   faults   what the captions say that the script does not, for a person to approve taking out:
--            [{ "key": "not-in-script", "text": "…" }]. Empty once they are taken out.
--   notes    what is only said under the clip: [{ "key": "too-brief" | "taken-out", "text": "…" }].
--   trimmed  a person approved the change: this finish was made without the words that are not in
--            the script. The heard words themselves stay in `words`, untouched.
--
-- Columns, not a table: each is one value of one finish.

alter table reel_clip_finishes
  add column if not exists faults  jsonb not null default '[]',
  add column if not exists notes   jsonb not null default '[]',
  add column if not exists trimmed boolean not null default false;

notify pgrst, 'reload schema';
