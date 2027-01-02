-- The words of a reel's end card, so they are written once for a reel and can be corrected (D740).
-- Spec: docs/superpowers/specs/2026-12-30-template-reels-finish-design.md ("End card").
--
-- template_reels (0127) gains:
--   end_card  the words the end card shows: { "line": text, "button": text, "where": text }. Null
--             until they are written. Asked once per reel and kept; a person's correction replaces it.
--
-- Two jsonb values gain a key without a schema change: template_reels.finish_settings (0132) gains
-- `endCard` and `useName`, and reel_clip_finishes.made_with (0132) gains `end`, what the finished
-- file's end card was made with.
--
-- A column, not a table: one value of one reel, read whole. No index: it is never filtered on.

alter table template_reels
  add column if not exists end_card jsonb;

notify pgrst, 'reload schema';
