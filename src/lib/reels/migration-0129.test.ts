import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// SQL is only checked by hand when it is applied; this pins what the code depends on.
const SQL = readFileSync(join(process.cwd(), "supabase/migrations/0129_reel_shot_order.sql"), "utf8");

describe("migration 0129", () => {
  it("sets a reel's shots to a list of ids in order, in one write, and deletes only the one it is told to", () => {
    expect(SQL).toContain("drop function if exists set_template_reel_shots(uuid, uuid[]);");
    expect(SQL).toContain("create or replace function set_template_reel_shots(p_reel_id uuid, p_ids uuid[], p_remove uuid) returns void");
    expect(SQL).toContain("for update");
    // The reel row is held first, so an insert of a shot (a key-share lock on its reel) waits for it.
    expect(SQL).toContain("perform 1 from template_reels where id = p_reel_id for update;");
    expect(SQL.indexOf("perform 1 from template_reels where id = p_reel_id for update;")).toBeLessThan(SQL.indexOf("perform 1 from template_reel_shots"));
    expect(SQL).not.toContain("for no key update");
    expect(SQL).toContain("raise exception 'the order must name shots of this reel, each once, and at least one'");
    expect(SQL).toContain("raise exception 'the reel has a shot this order does not name' using errcode = 'P0001'");
    expect(SQL).toContain("delete from template_reel_shots where reel_id = p_reel_id and id = p_remove");
    expect(SQL).not.toContain("id <> all(p_ids)");
  });
  it("is for the service role only, changes no table, and reloads the schema", () => {
    expect(SQL).toContain("revoke execute on function set_template_reel_shots(uuid, uuid[], uuid) from public, anon, authenticated");
    expect(SQL).toContain("grant execute on function set_template_reel_shots(uuid, uuid[], uuid) to service_role");
    expect(SQL).not.toMatch(/create table|alter table/i);
    expect(SQL.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });
});
