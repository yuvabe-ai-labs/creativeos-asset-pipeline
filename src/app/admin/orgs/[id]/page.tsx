import { notFound } from "next/navigation";
import { Eye } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { resolveImpersonationState } from "@/lib/auth/impersonation";
import { getOrgById } from "@/lib/db/organizations";
import { listGenerationsForOrgPage } from "@/lib/db/generations";
import { listImpersonationSessionPage } from "@/lib/db/impersonation-audit";
import { listAgencyPeople, listOpenInvites } from "@/lib/db/people";
import { listClientNames } from "@/lib/db/clients";
import { listOpenGrants } from "@/lib/db/credit-grants";
import { listBillingLog } from "@/lib/db/billing-admin";
import { getLiveSubscription } from "@/lib/db/billing-subscriptions";
import { getUsageOverview } from "@/lib/db/billing-usage";
import { listOwnerPayments } from "@/lib/db/billing-owner";
import { listCanvasActivityByClient } from "@/lib/db/canvases";
import { plansStanding, type UsageStanding } from "@/lib/billing/usage-standing";
import { agencyStatus, recentActivity } from "@/lib/admin/agency-overview";
import { OrgDetailTabs } from "./org-detail-tabs";
import { EnterImpersonationButton } from "./enter-impersonation-button";
import { PageHeader } from "@/components/shared/page-header";
import { AgencyHeaderLine } from "@/components/admin/agency/agency-header-line";
import { initials } from "@/lib/format/initials";
import { adminPageClass } from "@/components/admin/admin-page";

export const dynamic = "force-dynamic";

// Admin's agency page (direction A): a header that says how the agency stands, then Overview,
// Usage (the owner's Usage dashboard), Billing, People, Clients and Support. One round of reads.
export default async function OrgDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSuperAdmin();
  const { id } = await params;
  const org = await getOrgById(id);
  if (!org) notFound();

  const impersonation = await resolveImpersonationState();
  const isViewingThisOrg = impersonation.isImpersonating && impersonation.targetOrgId === org.id;

  const [people, invites, clients, recentRuns, usage, impersonationSessions, grants, billingLog, subscription, payments, canvases] = await Promise.all([
    listAgencyPeople(id),
    listOpenInvites(id),
    listClientNames(id),
    listGenerationsForOrgPage(id, { page: 1, pageSize: 10 }),
    getUsageOverview(id, "this_month"),
    listImpersonationSessionPage(id, { page: 1, pageSize: 20 }),
    listOpenGrants(id),
    listBillingLog(id),
    getLiveSubscription(id),
    listOwnerPayments(id),
    listCanvasActivityByClient(id),
  ]);

  const limit = org.monthly_credit_limit === null ? null : Number(org.monthly_credit_limit);
  const standing: UsageStanding = org.billing_mode === "managed" ? { mode: "managed", limit } : plansStanding(grants, subscription);
  const status = agencyStatus(org.billing_mode, subscription);
  const owner = people.find((p) => p.status === "owner") ?? null;
  const activity = recentActivity(recentRuns.rows, billingLog.entries, {
    people: new Map(people.map((p) => [p.userId, p.name])),
    clients: new Map(clients.map((c) => [c.id, c.name])),
    models: new Map(usage.groups.model.filter((m) => m.key).map((m) => [m.key as string, m.name])),
  });

  return (
    <main className={adminPageClass()}>
      <div className="mb-6">
        <PageHeader
          leading={
            <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-xl border bg-muted text-sm font-semibold text-muted-foreground">
              {initials(org.name)}
            </span>
          }
          title={org.name}
          subtitle={<AgencyHeaderLine status={status} ownerName={owner?.name ?? null} createdAt={org.created_at} lastActiveAt={recentRuns.rows[0]?.created_at ?? null} />}
          actions={
            isViewingThisOrg ? (
              // Offering "Enter as this agency" while already inside it is a dead control. Exit
              // lives in the banner, so this is a status, not an action.
              <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Eye className="size-3.5" strokeWidth={1.5} />
                You&rsquo;re viewing as this agency
              </span>
            ) : (
              <EnterImpersonationButton orgId={org.id} orgName={org.name} />
            )
          }
        />
      </div>
      <OrgDetailTabs
        org={org}
        people={people}
        invites={invites}
        clients={clients}
        usage={usage}
        standing={standing}
        status={status}
        activity={activity}
        owner={owner ? { name: owner.name, email: owner.email, joinedAt: owner.joinedAt } : null}
        impersonationSessions={impersonationSessions}
        grants={grants}
        billingLog={billingLog}
        subscription={subscription}
        payments={payments}
        canvases={canvases}
      />
    </main>
  );
}
