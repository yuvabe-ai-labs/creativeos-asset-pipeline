"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fetchUsageOverview, fetchUsageRuns } from "@/services/billing-usage.service";
import type { UsageBy, UsagePeriod } from "@/lib/billing/usage-period";
import type { UsageOverview } from "@/lib/billing/usage-overview";

// The Usage page (D597). Read-only, so nothing invalidates it; a minute of freshness is plenty for
// a monthly view. This month comes with the page (`initial`), so opening it makes no request.
// `orgId` is null for the owner's own agency, or the agency Admin is looking at.
export const usageKeys = {
  all: ["billing-usage"] as const,
  overview: (orgId: string | null, period: UsagePeriod) => [...usageKeys.all, orgId ?? "own", "overview", period] as const,
  runs: (orgId: string | null, by: UsageBy, key: string | null, period: UsagePeriod, page: number) => [...usageKeys.all, orgId ?? "own", "runs", by, key, period, page] as const,
};

export function useUsageOverview(period: UsagePeriod, initial?: UsageOverview, orgId: string | null = null) {
  return useQuery({
    queryKey: usageKeys.overview(orgId, period),
    queryFn: () => fetchUsageOverview(period, orgId),
    staleTime: 60_000,
    initialData: initial && initial.period === period ? initial : undefined,
  });
}

export function useUsageRuns(by: UsageBy, key: string | null, period: UsagePeriod, page: number, enabled: boolean, orgId: string | null = null) {
  return useQuery({ queryKey: usageKeys.runs(orgId, by, key, period, page), queryFn: () => fetchUsageRuns(by, key, period, page, orgId), staleTime: 60_000, enabled, placeholderData: keepPreviousData });
}
