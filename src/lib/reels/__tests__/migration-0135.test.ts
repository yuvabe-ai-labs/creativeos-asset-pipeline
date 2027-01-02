import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// SQL is only checked by hand when it is applied; this pins what the code depends on.
const FILE = join(process.cwd(), "supabase/migrations/0135_reel_end_card.sql");
const SQL = existsSync(FILE) ? readFileSync(FILE, "utf8") : "";
/** The statements only: the comments at the top may name anything. */
const CODE = SQL.split(/\r?\n/).filter((line) => !line.trimStart().startsWith("--")).join("\n");

describe("migration 0135", () => {
  it("keeps a reel's end card words on the reel, null until they are written", () => {
    expect(CODE).toMatch(/alter table template_reels\s+add column if not exists end_card jsonb;/);
  });
  it("drops and alters no column that is already there, and adds no index or policy", () => {
    expect(CODE).not.toMatch(/drop\s/i);
    expect(CODE).not.toMatch(/alter column/i);
    expect(CODE).not.toMatch(/create (unique )?index|create policy/i);
  });
  it("can be run twice, and tells the API about the new column", () => {
    expect(CODE).not.toMatch(/add column (?!if not exists)/);
    expect(SQL.trimEnd().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });
});
