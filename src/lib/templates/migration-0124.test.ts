// src/lib/templates/migration-0124.test.ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// SQL is only checked by hand when it is applied; this pins what the code depends on.
// "\r" is stripped so the checks hold on a checkout that converts line endings.
const SQL = readFileSync(join(process.cwd(), "supabase/migrations/0124_reel_templates_shot_sheet.sql"), "utf8").replace(/\r/g, "");

describe("migration 0124", () => {
  it("adds the new columns, re-runnable", () => {
    for (const col of ["rules text[] not null default '{}'", "camera_story text not null default ''", "feel text not null default ''", "left_out text[] not null default '{}'", "source jsonb"])
      expect(SQL).toContain(`add column if not exists ${col}`);
    expect(SQL.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });
  it("deletes the old concepts only while the old column is still there", () => {
    const guarded = SQL.slice(SQL.indexOf("if exists (select 1 from information_schema.columns"), SQL.indexOf("end if;"));
    expect(guarded).toContain("column_name = 'variables'");
    expect(guarded).toContain("delete from template_concepts;");
    expect(guarded).toContain("update template_categories set active = false;");
    expect(guarded).toContain("drop column variables");
    expect(SQL.match(/delete from template_concepts/g)).toHaveLength(1);
  });
  it("gives Skin nine details, three ticked, and five rules", () => {
    expect(SQL).toContain("not in ('skin_type', 'routine_step')");
    expect(SQL).toContain("in ('who', 'concern', 'moment_of_use')");
    expect(SQL.match(/^\s+'[A-Z][^']*(?:''[^']*)*\.'[,\n]/gm)).toHaveLength(5);
    expect(SQL).not.toMatch(/client_products/);
  });
});
