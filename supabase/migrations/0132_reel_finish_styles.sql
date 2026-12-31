-- A reel's caption style, and what each finish was made with (D734).
-- Spec: docs/superpowers/specs/2026-12-30-template-reels-finish-design.md ("Three choices", "Captions",
-- "Finishing again").
--
-- template_reels gains:
--   finish_settings  how this reel is finished: { "captionStyle": "none" | "highlight" | "karaoke" |
--                    "slam" | "editorial" }. Empty means nothing was chosen yet: the app's default.
--                    Written the moment a person picks a style; the video file waits for Finish again.
-- reel_clip_finishes (0130) gains:
--   made_with  the settings the finished file was made with, same shape. Null: made before this.
--   stressed   the clip's caption words ranked for stress, most important first: a list of word
--              indexes. Null: not ranked yet. []: ranked, none. Asked once per clip and kept.
--
-- Columns, not a table: each is one value of one reel or one finish.

alter table template_reels
  add column if not exists finish_settings jsonb not null default '{}';

alter table reel_clip_finishes
  add column if not exists made_with jsonb,
  add column if not exists stressed  jsonb;

notify pgrst, 'reload schema';
