// src/lib/products/migration-0120.test.ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// SQL is only checked by hand when it is applied; this pins what the code depends on.
const SQL = readFileSync(join(process.cwd(), "supabase/migrations/0120_client_products.sql"), "utf8");

describe("migration 0120", () => {
  it("adds the brand's products, re-runnable, tenant-safe and service role only", () => {
    expect(SQL).toContain("create table if not exists client_products");
    expect(SQL).toContain("foreign key (client_id, org_id) references clients (id, org_id) on delete cascade");
    expect(SQL).toContain("references template_categories(id) on delete restrict");
    expect(SQL).toContain("create unique index if not exists client_products_client_name_idx on client_products (client_id, lower(name))");
    expect(SQL).toContain("create index if not exists client_products_category_idx on client_products (category_id)");
    expect(SQL).toContain("check (jsonb_typeof(pictures) = 'array')");
    expect(SQL).toContain("check (jsonb_typeof(details) = 'object')");
    expect(SQL).toContain("alter table client_products enable row level security;");
    expect(SQL).not.toMatch(/create policy/i);
    expect(SQL.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });
});
