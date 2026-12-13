import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Pins what the free-credits-ended email reads and writes (D601).
const SQL = readFileSync(join(process.cwd(), "supabase/migrations/0107_free_credits_ended_email.sql"), "utf8");
const fn = (name: string) => {
  const start = SQL.search(new RegExp(`create (or replace )?function ${name}\\(`));
  expect(start, name).toBeGreaterThan(-1);
  return SQL.slice(start, SQL.indexOf("$$;", start));
};

describe("migration 0107", () => {
  it("adds the once-only column re-runnably, with an index for the free grants not yet told", () => {
    expect(SQL).toContain("alter table credit_grants add column if not exists ended_told_at timestamptz;");
    expect(SQL).toMatch(/create index if not exists credit_grants_free_ended_idx on credit_grants \(ends_at\)\s+where kind = 'free' and ended_told_at is null;/);
  });

  it("replaces the due read with one more argument that older calls can leave out", () => {
    expect(SQL).toContain("drop function if exists billing_owner_emails_due(numeric, interval, integer);");
    expect(fn("billing_owner_emails_due")).toContain("p_ended_within interval default interval '3 days'");
  });

  it("keeps the two emails of 0105 as they were", () => {
    const body = fn("billing_owner_emails_due");
    expect(body).toContain("(t.total - t.left_credits) / t.total >= p_low_share");
    expect(body).toContain("(o.low_credits_warned_at is null or t.arrived_at > o.low_credits_warned_at)");
    expect(body).toContain("g.kind = 'free' and g.ending_warned_at is null");
    expect(body).toContain("g.ends_at - g.created_at >= p_notice");
  });

  it("finds free grants that ended recently with a credit or more unused, no plan and no credits left to use", () => {
    const body = fn("billing_owner_emails_due");
    expect(body).toContain("'free_ended'::text");
    expect(body).toContain("g.kind = 'free' and g.ended_told_at is null");
    expect(body).toContain("g.ends_at <= now() and g.ends_at > now() - p_ended_within");
    expect(body).toContain("g.credits - g.used >= 1");
    expect(body).toContain("where og.org_id = g.org_id and og.left_credits > 0");
    expect(body.match(/s\.status in \('active', 'cancelling', 'payment_due', 'scheduled'\)/g)).toHaveLength(2);
  });

  it("claims each ended email once and gives back only its own claim", () => {
    expect(fn("claim_free_ended_email")).toContain("g.ended_told_at is null");
    expect(fn("release_free_ended_email")).toContain("g.ended_told_at = p_claimed");
  });

  it("keeps every function definer, service role only, and reloads the schema", () => {
    for (const sig of ["billing_owner_emails_due(numeric, interval, integer, interval)", "claim_free_ended_email(uuid)", "release_free_ended_email(uuid, timestamptz)"]) {
      expect(SQL).toContain(`revoke all on function ${sig} from public, anon, authenticated;`);
      expect(SQL).toContain(`grant execute on function ${sig} to service_role;`);
    }
    expect(SQL.match(/security definer\s+set search_path = public/g)).toHaveLength(3);
    expect(SQL.trimEnd().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });
});
