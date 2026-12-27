-- Template reels: add, remove and reorder a board's shots (D721). No table or column changes.
-- Sets a reel's shots to the ids given, in that order: positions become 0..n-1. It deletes only the
-- one shot it is told to (p_remove, or none), and refuses a change that does not name every other
-- shot of the reel, so a shot added at the same moment is never lost. A remove is the list without
-- that shot plus p_remove, a move is the list in a new order, and an add is the new row inserted
-- last and then the list with it in place.
-- p_ids must be at least one id, each once, each a shot of this reel; p_remove is not in p_ids.
-- Re-runnable.
drop function if exists set_template_reel_shots(uuid, uuid[]);
create or replace function set_template_reel_shots(p_reel_id uuid, p_ids uuid[], p_remove uuid) returns void
language plpgsql as $$
begin
  -- Inserting a shot takes a key-share lock on its reel through the foreign key, so an insert at the same moment waits
  -- for this to finish, and one that finished first is seen by the checks below.
  perform 1 from template_reels where id = p_reel_id for update;
  -- Two changes to one reel's shots run one after the other.
  perform 1 from template_reel_shots where reel_id = p_reel_id for update;
  if coalesce(cardinality(p_ids), 0) = 0
     or cardinality(p_ids) <> (select count(distinct x) from unnest(p_ids) as x)
     or exists (
       select 1 from unnest(p_ids) as x
       where not exists (select 1 from template_reel_shots s where s.id = x and s.reel_id = p_reel_id)
     ) then
    raise exception 'the order must name shots of this reel, each once, and at least one';
  end if;
  if p_remove is not null and p_remove = any(p_ids) then
    raise exception 'the order must name shots of this reel, each once, and at least one';
  end if;
  -- A shot added since the caller looked is in neither list: refuse, never delete it.
  if exists (
    select 1 from template_reel_shots s
    where s.reel_id = p_reel_id and not (s.id = any(p_ids)) and s.id is distinct from p_remove
  ) then
    raise exception 'the reel has a shot this order does not name' using errcode = 'P0001';
  end if;
  if p_remove is not null then
    delete from template_reel_shots where reel_id = p_reel_id and id = p_remove;
  end if;
  -- unique (reel_id, position) is checked row by row: the positions leave the way first.
  update template_reel_shots set position = -1 - position where reel_id = p_reel_id;
  update template_reel_shots s set position = (o.ord - 1)::int
  from unnest(p_ids) with ordinality as o(id, ord)
  where s.reel_id = p_reel_id and s.id = o.id;
end;
$$;

-- Only the server (service role) calls it.
revoke execute on function set_template_reel_shots(uuid, uuid[], uuid) from public, anon, authenticated;
grant execute on function set_template_reel_shots(uuid, uuid[], uuid) to service_role;

notify pgrst, 'reload schema';
