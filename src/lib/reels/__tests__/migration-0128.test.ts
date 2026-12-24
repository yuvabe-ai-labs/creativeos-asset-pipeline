import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// SQL is only checked by hand when it is applied; this pins what the code depends on.
const SQL = readFileSync(join(process.cwd(), "supabase/migrations/0128_reel_clip_versions.sql"), "utf8");

describe("migration 0128", () => {
  it("lets a version belong to a reel instead of a node, and to exactly one of them", () => {
    expect(SQL).toContain("alter table node_versions alter column node_id drop not null");
    expect(SQL).toContain("add column if not exists reel_id uuid references template_reels(id) on delete cascade");
    expect(SQL).toContain("drop constraint if exists node_versions_one_owner");
    expect(SQL).toContain("add constraint node_versions_one_owner check (num_nonnulls(node_id, reel_id) = 1)");
    expect(SQL).toContain("create index if not exists node_versions_reel_idx on node_versions (reel_id, created_at) where reel_id is not null");
  });
  it("finds a reel's version's agency through the reel", () => {
    expect(SQL).toContain("create or replace function set_node_version_org_id");
    expect(SQL).toMatch(/from template_reels/);
  });
  it("allows one clip being made per reel", () => {
    expect(SQL).toContain(
      "create unique index if not exists generations_one_reel_video_running on generations (reel_id) where reel_id is not null and type = 'video' and status = 'running'",
    );
  });
  it("reads each reel's newest video run for the service role only", () => {
    expect(SQL).toContain("create or replace function template_reel_latest_video(p_reel_ids uuid[])");
    expect(SQL).toContain("security definer");
    expect(SQL).toContain("set search_path = public");
    expect(SQL).toContain("revoke all on function template_reel_latest_video(uuid[]) from public, anon, authenticated");
    expect(SQL).toContain("grant execute on function template_reel_latest_video(uuid[]) to service_role");
  });
  it("adds no table, no policy and does not touch the canvas's timestamp trigger", () => {
    expect(SQL).not.toMatch(/create table/i);
    expect(SQL).not.toMatch(/create policy/i);
    expect(SQL).not.toContain("touch_canvas");
    expect(SQL.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });
});
