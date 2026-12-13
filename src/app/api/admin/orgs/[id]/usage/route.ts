import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { apiError, apiOk, withTryCatch } from "@/lib/api/route-helpers";
import { getUsageOverview } from "@/lib/db/billing-usage";
import { isUsagePeriod } from "@/lib/billing/usage-period";

// GET /api/admin/orgs/:id/usage?period= — the owner's Usage numbers for this agency, on its Admin
// page's Usage tab (the same read as /api/billing/usage). Super admin only.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireSuperAdmin();
  const { id: orgId } = await params;
  const period = new URL(req.url).searchParams.get("period") ?? "this_month";
  if (!isUsagePeriod(period)) return apiError("Pick a month.", 400);
  return withTryCatch("Could not load usage.", async () => apiOk(await getUsageOverview(orgId, period)));
}
