-- Template reels: add, remove and reorder a board's shots (D721). No table or column changes.
-- Sets a reel's shots to the ids given, in that order: positions become 0..n-1, and every shot of
-- the reel that is NOT named is deleted. So a remove is the list without that shot, a move is the
-- list in a new order, and an add is the new row inserted last and then the list with it in place.
-- p_ids must be at least one id, each once, each a shot of this reel. Re-runnable.
create or replace function set_template_reel_shots(p_reel_id uuid, p_ids uuid[]) returns void
language plpgsql as $$
begin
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
  delete from template_reel_shots where reel_id = p_reel_id and id <> all(p_ids);
  -- unique (reel_id, position) is checked row by row: the positions leave the way first.
  update template_reel_shots set position = -1 - position where reel_id = p_reel_id;
  update template_reel_shots s set position = (o.ord - 1)::int
  from unnest(p_ids) with ordinality as o(id, ord)
  where s.reel_id = p_reel_id and s.id = o.id;
end;
$$;

-- Only the server (service role) calls it.
revoke execute on function set_template_reel_shots(uuid, uuid[]) from public, anon, authenticated;
grant execute on function set_template_reel_shots(uuid, uuid[]) to service_role;

notify pgrst, 'reload schema';
