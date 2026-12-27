import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// SQL is only checked by hand when it is applied; this pins what the code depends on.
const SQL = readFileSync(join(process.cwd(), "supabase/migrations/0129_reel_shot_order.sql"), "utf8");

describe("migration 0129", () => {
  it("sets a reel's shots to a list of ids in order, in one write, and deletes the ones not named", () => {
    expect(SQL).toContain("create or replace function set_template_reel_shots(p_reel_id uuid, p_ids uuid[]) returns void");
    expect(SQL).toContain("for update");
    expect(SQL).toContain("raise exception 'the order must name shots of this reel, each once, and at least one'");
    expect(SQL).toContain("delete from template_reel_shots");
  });
  it("is for the service role only, changes no table, and reloads the schema", () => {
    expect(SQL).toContain("revoke execute on function set_template_reel_shots(uuid, uuid[]) from public, anon, authenticated");
    expect(SQL).toContain("grant execute on function set_template_reel_shots(uuid, uuid[]) to service_role");
    expect(SQL).not.toMatch(/create table|alter table/i);
    expect(SQL.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });
});
