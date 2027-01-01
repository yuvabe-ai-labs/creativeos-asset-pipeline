-- What a clip's cuts are, and which transitions suit them, so a reel's transitions are chosen once (D739).
-- Spec: docs/superpowers/specs/2026-12-30-template-reels-finish-design.md ("Transitions", "Who decides what").
--
-- reel_clip_finishes (0130) gains:
--   transitions  the clip's cuts and a model's ranking of them: { "cuts": [seconds], "shots": n,
--                "ranked": [["flash" | "leak" | "zoom" | "whip" | "dip", ...], ...] | null,
--                "order": [cut index, ...] }. `shots` is how many shots the script the clip was
--                made from has; `ranked` is per cut, best first (an empty list is a plain cut; null
--                is not asked yet); `order` is the cuts, most important first. Null: the clip's cuts
--                have not been measured. Asked once per clip and kept, like `words` and `stressed`;
--                code decides which transition each cut gets from it.
--
-- A column, not a table: it is one value of one finish, read whole. No index: it is never filtered on.

alter table reel_clip_finishes
  add column if not exists transitions jsonb;

notify pgrst, 'reload schema';
