import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// SQL is only checked by hand when it is applied; this pins what the code depends on.
const FILE = join(process.cwd(), "supabase/migrations/0131_reel_finish_check.sql");
const SQL = existsSync(FILE) ? readFileSync(FILE, "utf8") : "";

describe("migration 0131", () => {
  it("lets a finish be stopped by the check", () => {
    expect(SQL).toContain("drop constraint if exists reel_clip_finishes_status_check");
    expect(SQL).toContain("check (status in ('working', 'done', 'failed', 'stopped'))");
  });
  it("keeps what the check found, whether a person kept it anyway, and why a clip is left as made", () => {
    for (const column of [
      "add column if not exists faults  jsonb not null default '[]'",
      "add column if not exists notes   jsonb not null default '[]'",
      "add column if not exists kept    boolean not null default false",
      "add column if not exists as_made text",
    ]) expect(SQL).toContain(column);
    expect(SQL).toContain("check (as_made in ('no-voice', 'captions-off'))");
  });
  it("marks the clips already left as made for having no voice", () => {
    expect(SQL).toMatch(/update reel_clip_finishes\s+set as_made = 'no-voice'\s+where status = 'done' and output is null and as_made is null;/);
  });
  it("gives a reel its finish settings", () => {
    expect(SQL).toContain("alter table template_reels add column if not exists finish_settings jsonb not null default '{}'");
  });
  it("can be run twice, and tells the API about the new columns", () => {
    expect(SQL).not.toMatch(/add column (?!if not exists)/);
    expect(SQL).toContain("drop constraint if exists reel_clip_finishes_as_made_check");
    expect(SQL.trimEnd().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });
});
