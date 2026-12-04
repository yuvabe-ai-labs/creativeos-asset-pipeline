// src/lib/canvas-copilot/migration-0109.test.ts
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// SQL is only checked by hand on staging (docs/auth-production-migration.md); this pins what the code
// depends on (D609): clearing marks rows, and a cleared opening never blocks the fresh one.
const FILE = join(process.cwd(), "supabase/migrations/0109_canvas_copilot_cleared.sql");
const sql = () => readFileSync(FILE, "utf8").replace(/\s+/g, " ");

describe("migration 0109", () => {
  it("exists", () => {
    expect(existsSync(FILE)).toBe(true);
  });

  it("adds a nullable cleared-at time to the thread's messages, safely re-runnable", () => {
    expect(sql()).toContain("alter table client_copilot_messages add column if not exists cleared_at timestamptz;");
  });

  it("lets the fresh opening be stored after a clear: the one-opening rule ignores cleared rows", () => {
    expect(sql()).toContain("drop index if exists client_copilot_messages_opening_idx;");
    expect(sql()).toContain(
      "create unique index if not exists client_copilot_messages_opening_idx on client_copilot_messages (client_id, thread, coalesce(canvas_id, '00000000-0000-0000-0000-000000000000'::uuid)) where is_opening and cleared_at is null;",
    );
  });

  it("tells PostgREST about the new column", () => {
    expect(sql()).toContain("notify pgrst, 'reload schema';");
  });
});
