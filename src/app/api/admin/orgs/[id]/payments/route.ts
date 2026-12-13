import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { apiOk, withTryCatch } from "@/lib/api/route-helpers";
import { listOwnerPayments } from "@/lib/db/billing-owner";
import { pageParam } from "@/lib/billing/usage-page-size";

// GET /api/admin/orgs/:id/payments?page=N — older pages of an agency's payments on its Admin
// Billing tab (the same list the owner sees). Page 1 comes with the page. Super admin only.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireSuperAdmin();
  const { id: orgId } = await params;
  const page = pageParam(new URL(req.url).searchParams.get("page"));
  return withTryCatch("Could not load payments.", async () => apiOk(await listOwnerPayments(orgId, page)));
}
