-- A reel's video clips are versions in the canvas's versions table (D702, slice 4 "Make it").
-- Spec: docs/superpowers/specs/2026-12-22-template-reels-make-it-design.md
--
-- node_versions: a version belongs to a node (a canvas) or to a reel, never both and never neither.
-- A reel's version is a finished clip: its video address is `output`, the model is `model_used`,
-- the clip's length is `params_used.durationSeconds`, and what the clip was made from is kept under
-- `inputs_used.clip` (the shape, the avatar, the pictures that were ticked, the shots' words).
-- A clip being made, or one that failed, is not a version: it is the reel's video row in
-- `generations`, as a canvas video that is running or failed is.
--
-- The browser never reads a reel's version: its read rule (0065) goes through the node, which a reel's
-- version has not, so it is read on the server only. The approval queue joins through
-- `nodes.active_version_id`, so a reel's version never appears in it either. The canvas's
-- timestamp trigger (0008) finds no canvas without a node and changes nothing; it is left as it is.
--
-- generations: one video being made per reel, and one function that reads each reel's newest video run
-- (one row per reel, so the API's row limit never cuts it).

alter table node_versions alter column node_id drop not null;
alter table node_versions add column if not exists reel_id uuid references template_reels(id) on delete cascade;
alter table node_versions drop constraint if exists node_versions_one_owner;
alter table node_versions add constraint node_versions_one_owner check (num_nonnulls(node_id, reel_id) = 1);
create index if not exists node_versions_reel_idx on node_versions (reel_id, created_at) where reel_id is not null;

-- The agency of a version is found through its node, or through its reel.
create or replace function set_node_version_org_id() returns trigger
language plpgsql as $$
begin
  if new.org_id is null and new.node_id is not null then
    select cl.org_id into new.org_id
      from nodes n
      join canvases cv on cv.id = n.canvas_id
      join clients  cl on cl.id = cv.client_id
     where n.id = new.node_id;
  elsif new.org_id is null and new.reel_id is not null then
    select r.org_id into new.org_id from template_reels r where r.id = new.reel_id;
  end if;
  return new;
end;
$$;

-- One clip being made per reel: Make it pressed twice, or in two tabs, starts one.
create unique index if not exists generations_one_reel_video_running on generations (reel_id) where reel_id is not null and type = 'video' and status = 'running';

create or replace function template_reel_latest_video(p_reel_ids uuid[])
returns table (id uuid, reel_id uuid, status text, error text, model_used text, params_snapshot jsonb,
               inputs_snapshot jsonb, version_id uuid, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select distinct on (g.reel_id) g.id, g.reel_id, g.status, g.error, g.model_used, g.params_snapshot,
         g.inputs_snapshot, g.version_id, g.created_at
    from generations g
   where g.reel_id = any(p_reel_ids) and g.type = 'video'
   order by g.reel_id, g.created_at desc
$$;

revoke all on function template_reel_latest_video(uuid[]) from public, anon, authenticated;
grant execute on function template_reel_latest_video(uuid[]) to service_role;

notify pgrst, 'reload schema';
