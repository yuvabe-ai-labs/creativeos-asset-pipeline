import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// SQL is only checked by hand when it is applied; this pins what the code depends on.
const FILE = join(process.cwd(), "supabase/migrations/0132_reel_finish_styles.sql");
const SQL = existsSync(FILE) ? readFileSync(FILE, "utf8") : "";
/** The statements only: the comments at the top may name anything. */
const CODE = SQL.split(/\r?\n/).filter((line) => !line.trimStart().startsWith("--")).join("\n");

describe("migration 0132", () => {
  it("keeps a reel's finish settings on the reel, with nothing chosen as the default", () => {
    expect(CODE).toMatch(/alter table template_reels\s+add column if not exists finish_settings jsonb not null default '\{\}'/);
  });
  it("keeps what a finish was made with and its stressed words, null until there is something to keep", () => {
    expect(CODE).toMatch(/alter table reel_clip_finishes\s+add column if not exists made_with jsonb,\s+add column if not exists stressed  jsonb;/);
  });
  it("drops and alters no column that is already there", () => {
    expect(CODE).not.toMatch(/drop\s/i);
    expect(CODE).not.toMatch(/alter column/i);
    expect(CODE).not.toContain("status");
  });
  it("can be run twice, and tells the API about the new columns", () => {
    expect(CODE).not.toMatch(/add column (?!if not exists)/);
    expect(SQL.trimEnd().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });
});
