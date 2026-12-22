import "server-only";
import { listOpenGrants } from "@/lib/db/credit-grants";
import { getOrgById, getOrgCreditUsage } from "@/lib/db/organizations";

/** The credits an agency can still spend right now, for a check made before several paid runs
 *  start together. Null when no limit applies (an agency Yuvabe manages with no monthly limit).
 *  A paying agency has what is left on its open credits, the same grants its Usage page adds up;
 *  a managed one has what is left of this month's limit. The reservation each run makes is still
 *  what decides: this only refuses early, before anything has started. */
export async function availableCredits(orgId: string): Promise<number | null> {
  const org = await getOrgById(orgId);
  if (!org) throw new Error("That agency was not found.");
  if (org.billing_mode === "managed") {
    if (org.monthly_credit_limit === null) return null;
    return Math.max(0, Number(org.monthly_credit_limit) - (await getOrgCreditUsage(orgId)));
  }
  return (await listOpenGrants(orgId)).reduce((sum, g) => sum + g.left, 0);
}
