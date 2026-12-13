import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { apiError, apiOk, withTryCatch } from "@/lib/api/route-helpers";
import { listUsageRuns } from "@/lib/db/billing-usage";
import { isUsageBy, isUsageKey, isUsagePeriod } from "@/lib/billing/usage-period";
import { pageParam } from "@/lib/billing/usage-page-size";

// GET /api/admin/orgs/:id/usage/runs — one group's runs for this agency, on its Admin page's Usage
// tab (the same read as /api/billing/usage/runs). Super admin only.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireSuperAdmin();
  const { id: orgId } = await params;
  const q = new URL(req.url).searchParams;
  const by = q.get("by");
  const period = q.get("period") ?? "this_month";
  const key = q.get("key") || null;
  const page = pageParam(q.get("page"));
  if (!isUsageBy(by) || !isUsagePeriod(period) || !isUsageKey(by, key)) return apiError("Pick a group and a month.", 400);
  return withTryCatch("Could not load the runs.", async () => apiOk(await listUsageRuns(orgId, by, key, period, page)));
}
