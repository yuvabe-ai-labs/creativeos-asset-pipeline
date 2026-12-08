import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// SQL is checked by hand on staging (docs/auth-production-migration.md); this pins what the code reads.
const SQL = readFileSync(join(process.cwd(), "supabase/migrations/0112_media_cards.sql"), "utf8");

describe("migration 0112", () => {
  it("keeps one card per picture URL, like the other media caches", () => {
    expect(SQL).toMatch(/create table if not exists media_cards \(\s*url\s+text primary key/);
  });
  it("holds the kind, name and description the writer reads, and the model that wrote them", () => {
    for (const col of ["kind ", "name ", "about ", "model "]) expect(SQL).toContain(col);
    expect(SQL).toContain("check (kind in ('person', 'product', 'place', 'storyboard', 'logo', 'style', 'scene'))");
  });
  it("is reached only through the service role", () => {
    expect(SQL).toContain("alter table media_cards enable row level security;");
    expect(SQL).not.toContain("create policy");
  });
});
