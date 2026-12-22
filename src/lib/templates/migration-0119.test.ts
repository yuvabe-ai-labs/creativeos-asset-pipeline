// src/lib/templates/migration-0119.test.ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// SQL is only checked by hand when it is applied; this pins what the code depends on.
const SQL = readFileSync(join(process.cwd(), "supabase/migrations/0119_reel_templates.sql"), "utf8");

describe("migration 0119", () => {
  it("adds the two platform-wide tables, re-runnable, service role only", () => {
    expect(SQL).toContain("create table if not exists template_categories");
    expect(SQL).toContain("create table if not exists template_concepts");
    expect(SQL).toContain("references template_categories(id) on delete cascade");
    expect(SQL).toContain("alter table template_categories enable row level security;");
    expect(SQL).toContain("alter table template_concepts enable row level security;");
    expect(SQL).not.toMatch(/create policy/i);
    expect(SQL).toContain("check (on_screen in ('person', 'hands', 'none'))");
    expect(SQL).toContain("check (sound in ('voice', 'music'))");
    expect(SQL).toContain("check (length_seconds between 5 and 60)");
    expect(SQL).toContain("unique (category_id, name)");
    expect(SQL).toContain("create index if not exists template_concepts_category_sort_idx on template_concepts (category_id, sort)");
    expect(SQL.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });

  it("seeds Skin off, with 11 fields (6 fixed, 5 variable) and 6 concepts, without overwriting edits", () => {
    expect(SQL).toContain("on conflict (key) do nothing");
    expect(SQL).toContain("on conflict (category_id, name) do nothing");
    expect(SQL.match(/"kind": "fixed"/g)).toHaveLength(6);
    expect(SQL.match(/"kind": "variable"/g)).toHaveLength(5);
    for (const name of ["Night routine", "Texture close-up", "Mirror talk", "Ingredient spotlight", "Morning routine", "Product hero, no voice"]) expect(SQL).toContain(`'${name}'`);
    expect(SQL.match(/"example": ""/g)).toHaveLength(16); // every seeded variable, none with a video value yet
    expect(SQL.match(/'music'/g)).toHaveLength(2); // the check constraint + Product hero
    expect(SQL.match(/"label": /g)).toHaveLength(36); // 6 + 6 + 6 + 6 + 5 + 7 beats
    expect(SQL.match(/ 20,$/gm)).toHaveLength(6); // every seeded concept is 20 s until a video sets it (D663)
  });
});
