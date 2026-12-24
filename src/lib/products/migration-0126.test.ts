// src/lib/products/migration-0126.test.ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// SQL is only checked by hand when it is applied; this pins what the code depends on.
const SQL = readFileSync(join(process.cwd(), "supabase/migrations/0126_product_page_link.sql"), "utf8");

describe("migration 0126", () => {
  it("gives a product its page, re-runnable, and adds no table", () => {
    expect(SQL).toMatch(/add column if not exists page_url text/);
    expect(SQL).toMatch(/page_job_id uuid references background_jobs\(id\) on delete set null/);
    expect(SQL).toMatch(/create index if not exists client_products_page_job_idx/);
    expect(SQL).not.toMatch(/create table/i);
    expect(SQL.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });
  it("rebuilds Skin's details only: Can't claim goes, three may be suggested, the order is kept", () => {
    expect(SQL).toMatch(/f->>'key' <> 'cant_claim'/);
    expect(SQL).toMatch(/'who', 'moment_of_use', 'visible_on_camera'/);
    expect(SQL).toMatch(/order by ord/);
    expect(SQL).toMatch(/where c\.key = 'skin'/);
    expect(SQL.match(/update template_categories/g)).toHaveLength(1);
  });
});
