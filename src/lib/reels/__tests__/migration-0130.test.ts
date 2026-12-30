import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// SQL is only checked by hand when it is applied; this pins what the code depends on.
const FILE = join(process.cwd(), "supabase/migrations/0130_reel_clip_finishes.sql");
const SQL = existsSync(FILE) ? readFileSync(FILE, "utf8") : "";

describe("migration 0130", () => {
  it("makes one finish per clip version, gone with its clip or its reel", () => {
    expect(SQL).toContain("create table if not exists reel_clip_finishes");
    expect(SQL).toContain("version_id uuid not null unique references node_versions(id) on delete cascade");
    expect(SQL).toContain("reel_id    uuid not null references template_reels(id) on delete cascade");
    expect(SQL).toContain("org_id     uuid not null references organizations(id)");
  });
  it("knows three states", () => {
    expect(SQL).toContain("check (status in ('working', 'done', 'failed'))");
  });
  it("keeps the words, the lines, the file and the run that owns the row", () => {
    for (const column of ["steps      jsonb not null default '[]'", "words      jsonb", "output     text", "error      text", "run_token  uuid not null"]) {
      expect(SQL).toContain(column);
    }
  });
  it("is read by reel, on the server only", () => {
    expect(SQL).toContain("create index if not exists reel_clip_finishes_reel_idx on reel_clip_finishes (reel_id)");
    expect(SQL).toContain("alter table reel_clip_finishes enable row level security");
    expect(SQL).not.toContain("create policy");
  });
  it("tells the API about the new table", () => {
    expect(SQL.trimEnd().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });
});
