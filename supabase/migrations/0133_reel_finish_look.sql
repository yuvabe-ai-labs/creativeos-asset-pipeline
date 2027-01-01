-- What was found in a reel's clip, so its captions stay off faces and the product (D738).
-- Spec: docs/superpowers/specs/2026-12-30-template-reels-finish-design.md ("Captions", "Who decides what").
--
-- reel_clip_finishes (0130) gains:
--   look  where the clip cuts, and where the product, its label and any face are in a frame taken
--         every half second: { "cuts": [seconds], "frames": [{ "t": seconds, "found": [{ "kind":
--         "face" | "label" | "product", "x", "y", "w", "h" }] }] }, boxes in pixels of a 1080 x 1920
--         frame. Null: the clip has not been looked at. Asked once per clip and kept, like `words`
--         and `stressed`; code decides where captions go from it.
--
-- A column, not a table: it is one value of one finish, read whole. No index: it is never filtered on.

alter table reel_clip_finishes
  add column if not exists look jsonb;

notify pgrst, 'reload schema';
