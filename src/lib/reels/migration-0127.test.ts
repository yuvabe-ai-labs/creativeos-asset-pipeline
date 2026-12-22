import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// SQL is only checked by hand when it is applied; this pins what the code depends on.
const SQL = readFileSync(join(process.cwd(), "supabase/migrations/0127_template_reels.sql"), "utf8");

describe("migration 0127", () => {
  it("adds a reel and its shots, re-runnable, tenant-safe and service role only", () => {
    expect(SQL).toContain("create table if not exists template_reels");
    expect(SQL).toContain("create table if not exists template_reel_shots");
    expect(SQL).toContain("foreign key (client_id, org_id) references clients (id, org_id) on delete cascade");
    expect(SQL).toContain("removed_at");
    expect(SQL).toContain("unique (reel_id, position)");
    expect(SQL.match(/enable row level security/g)).toHaveLength(2);
    expect(SQL).not.toMatch(/create policy/i);
    expect(SQL.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });
  it("lets a generation belong to a reel", () => {
    expect(SQL).toContain("add column if not exists reel_id uuid references template_reels(id) on delete cascade");
    expect(SQL).toContain("create index if not exists generations_reel_id_idx on generations (reel_id)");
    expect(SQL).toContain("drop constraint if exists generations_owner_check");
    expect(SQL).toContain("reel_id is not null or record_only");
  });
  it("keeps a reel's states and a sketch's states to the ones the code knows", () => {
    expect(SQL).toContain("check (status in ('writing', 'drawing', 'ready', 'failed'))");
    expect(SQL).toContain("check (sketch_status in ('none', 'drawing', 'ready', 'failed'))");
  });
});
