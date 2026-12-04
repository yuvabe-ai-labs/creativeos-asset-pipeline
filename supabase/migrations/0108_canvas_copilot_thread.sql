-- Copilot on the canvas (D602). Spec: docs/superpowers/specs/2026-11-26-copilot-canvas-design.md.
--
-- A canvas gets its own copilot thread, stored in the same two tables as the client's onboarding
-- thread. The thread kind stays a small closed set ('onboarding', 'canvas'); WHICH canvas is a
-- column (`canvas_id`), not part of the thread name, so it is a real foreign key that cascades when
-- the canvas is deleted, and a thread name never has to be parsed for an id.
--
-- The pairing CHECK ties the two together: a canvas thread always has a canvas_id, an onboarding
-- thread never does.
--
-- NOT applied by the code or the agent. Cyril applies this migration.

-- ---------------------------------------------------------------------------------------------
-- client_copilot_messages
-- ---------------------------------------------------------------------------------------------
alter table client_copilot_messages
  add column canvas_id uuid references canvases(id) on delete cascade;

-- The thread CHECK in 0064 is inline and unnamed, so Postgres named it <table>_<column>_check.
alter table client_copilot_messages drop constraint if exists client_copilot_messages_thread_check;
alter table client_copilot_messages
  add constraint client_copilot_messages_thread_check check (thread in ('onboarding', 'canvas'));
alter table client_copilot_messages
  add constraint client_copilot_messages_canvas_pair_check check ((thread = 'canvas') = (canvas_id is not null));

-- Reading one canvas's thread, in order.
create index client_copilot_messages_canvas_idx on client_copilot_messages (canvas_id, seq)
  where canvas_id is not null;

-- At most one opening message per thread; a canvas thread is one per canvas, so the canvas id is
-- part of the key (null, for onboarding, is folded to a fixed uuid so nulls still collide).
drop index client_copilot_messages_opening_idx;
create unique index client_copilot_messages_opening_idx
  on client_copilot_messages (client_id, thread, coalesce(canvas_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where is_opening;

-- ---------------------------------------------------------------------------------------------
-- copilot_turn_traces
-- ---------------------------------------------------------------------------------------------
alter table copilot_turn_traces
  add column canvas_id uuid references canvases(id) on delete cascade;

alter table copilot_turn_traces drop constraint if exists copilot_turn_traces_thread_check;
alter table copilot_turn_traces
  add constraint copilot_turn_traces_thread_check check (thread in ('onboarding', 'canvas'));
alter table copilot_turn_traces
  add constraint copilot_turn_traces_canvas_pair_check check ((thread = 'canvas') = (canvas_id is not null));

-- One canvas's turns, newest first.
create index copilot_turn_traces_canvas_idx on copilot_turn_traces (canvas_id, created_at desc)
  where canvas_id is not null;
