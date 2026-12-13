import { readJson } from "./read-json";
import type { UsageBy, UsagePeriod } from "@/lib/billing/usage-period";
import type { UsageOverview } from "@/lib/billing/usage-overview";
import type { UsageRunsPage } from "@/lib/db/billing-usage";

// The Usage page (D597): one call per route, typed through readJson. `orgId` is set when Admin
// reads another agency's usage; without it the owner's own agency is read.
const base = (orgId: string | null) => (orgId ? `/api/admin/orgs/${orgId}/usage` : "/api/billing/usage");

export async function fetchUsageOverview(period: UsagePeriod, orgId: string | null = null): Promise<UsageOverview> {
  return readJson<UsageOverview>(await fetch(`${base(orgId)}?period=${period}`), "Could not load usage.");
}

export async function fetchUsageRuns(by: UsageBy, key: string | null, period: UsagePeriod, page: number, orgId: string | null = null): Promise<UsageRunsPage> {
  const qs = new URLSearchParams({ by, period, page: String(page) });
  if (key) qs.set("key", key);
  return readJson<UsageRunsPage>(await fetch(`${base(orgId)}/runs?${qs}`), "Could not load the runs.");
}
