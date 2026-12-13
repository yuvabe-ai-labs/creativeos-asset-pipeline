import "server-only";
import { getOrgById } from "@/lib/db/organizations";
import { loginEmails, ownerIds } from "@/lib/db/people";

/** The owners' addresses, the agency's name and how it is billed; null when there is no one to tell. */
export async function ownersOf(orgId: string): Promise<{ agency: string; to: string[]; billingMode: "managed" | "plans" } | null> {
  const [org, owners] = await Promise.all([getOrgById(orgId), ownerIds(orgId)]);
  const to = await loginEmails(owners);
  return org && to.length > 0 ? { agency: org.name, to, billingMode: org.billing_mode } : null;
}
