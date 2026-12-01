-- Clearing a canvas's copilot chat (D580). Spec: docs/superpowers/specs/2026-12-01-canvas-copilot-clear-history-design.md.
--
-- "Clear chat" marks every message of a canvas's thread with the time it was cleared; it never deletes
-- one. Cleared messages are never shown or read by the copilot again, but they stay for evals and
-- debugging: a change card's outcome (landed, failed, undone) is the label an eval needs, and the
-- turn traces are swept after 30 days.
--
-- The one-opening-per-thread rule must ignore a cleared opening, or the fresh opening stored on the
-- next turn would collide with it.
--
-- Safe to re-run. NOT applied by the code or the agent. Cyril applies this migration, before the code
-- that reads `cleared_at` deploys.

alter table client_copilot_messages add column if not exists cleared_at timestamptz;

drop index if exists client_copilot_messages_opening_idx;
create unique index if not exists client_copilot_messages_opening_idx
  on client_copilot_messages (client_id, thread, coalesce(canvas_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where is_opening and cleared_at is null;

notify pgrst, 'reload schema';
