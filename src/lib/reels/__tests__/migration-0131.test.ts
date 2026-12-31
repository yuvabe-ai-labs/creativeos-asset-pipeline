import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// SQL is only checked by hand when it is applied; this pins what the code depends on.
const FILE = join(process.cwd(), "supabase/migrations/0131_reel_finish_check.sql");
const SQL = existsSync(FILE) ? readFileSync(FILE, "utf8") : "";

describe("migration 0131", () => {
  it("keeps what the check found, what it only notes, and whether the words were taken out", () => {
    for (const column of [
      "add column if not exists faults  jsonb not null default '[]'",
      "add column if not exists notes   jsonb not null default '[]'",
      "add column if not exists trimmed boolean not null default false",
    ]) expect(SQL).toContain(column);
  });
  it("adds no state: a reel with something found is still a finished reel", () => {
    expect(SQL).not.toContain("status");
    expect(SQL).not.toContain("template_reels add");
  });
  it("can be run twice, and tells the API about the new columns", () => {
    expect(SQL).not.toMatch(/add column (?!if not exists)/);
    expect(SQL.trimEnd().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });
});
