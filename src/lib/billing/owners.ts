import "server-only";
import { getOrgById } from "@/lib/db/organizations";
import { loginEmails, ownerIds } from "@/lib/db/people";

/** The owners' addresses and the agency's name; null when there is no one to tell. */
export async function ownersOf(orgId: string): Promise<{ agency: string; to: string[] } | null> {
  const [org, owners] = await Promise.all([getOrgById(orgId), ownerIds(orgId)]);
  const to = await loginEmails(owners);
  return org && to.length > 0 ? { agency: org.name, to } : null;
}
