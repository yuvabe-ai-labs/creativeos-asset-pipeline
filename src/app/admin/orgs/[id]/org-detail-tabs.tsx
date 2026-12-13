"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { usePeople } from "@/hooks/queries/people";
import { ORG_TAB_LABEL, orgTabFrom, orgTabUrl, type OrgTab } from "./org-tabs";
import { Tabs, TabsList, TabsContent } from "@/components/ui/tabs";
import { COUNT_TABS_LIST, CountTabTrigger } from "@/components/shared/count-tab-trigger";
import { cn } from "@/lib/utils";
import { ResetPasswordDialog } from "./reset-password-dialog";
import { TeamPeople } from "@/components/team/team-people";
import { AdminClientsTab } from "./admin-clients-tab";
import type { AgencyPerson, OpenInvite } from "@/lib/people/types";
import type { ClientBrief } from "@/lib/db/types";
import type { PersonExtra } from "@/components/team/person-entry-row";
import { ImpersonationAudit } from "@/components/admin/impersonation-audit/impersonation-audit";
import type { OrgRow } from "@/lib/db/organizations";
import type { UsageOverview } from "@/lib/billing/usage-overview";
import type { UsageStanding } from "@/lib/billing/usage-standing";
import type { ActivityItem, AgencyStatus } from "@/lib/admin/agency-overview";
import { UsageDashboard } from "@/components/billing/owner/usage/usage-dashboard";
import { OverviewTab, type OverviewOwner } from "@/components/admin/agency/overview-tab";
import type { ImpersonationSessionPage } from "@/lib/db/impersonation-audit";
import type { OpenGrant } from "@/lib/billing/grants";
import type { BillingLogPage } from "@/lib/db/billing-admin";
import type { LiveSubscription } from "@/lib/db/billing-subscriptions";
import { BillingTab } from "@/components/admin/billing/billing-tab";
import type { OwnerPaymentsPage } from "@/lib/db/billing-owner";
import type { ClientCanvasActivity } from "@/lib/db/canvases";

export function OrgDetailTabs({
  org,
  people,
  invites,
  clients,
  usage,
  standing,
  status,
  activity,
  owner,
  impersonationSessions,
  grants,
  billingLog,
  subscription,
  payments,
  canvases,
}: {
  org: OrgRow;
  people: AgencyPerson[];
  invites: OpenInvite[];
  clients: ClientBrief[];
  usage: UsageOverview;
  standing: UsageStanding;
  status: AgencyStatus;
  activity: ActivityItem[];
  owner: OverviewOwner;
  impersonationSessions: ImpersonationSessionPage;
  grants: OpenGrant[];
  billingLog: BillingLogPage;
  subscription: LiveSubscription | null;
  payments: OwnerPaymentsPage;
  canvases: ClientCanvasActivity[];
}) {
  // The tab and the focused person live in the URL (Set permissions in the Clients tab links to
  // ?tab=people&person=). Switching tabs pushes the URL with the History API, which Next keeps in
  // step with useSearchParams without a server round trip or remounting the tabs.
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const tab = orgTabFrom(searchParams.get("tab"));
  const focusUserId = searchParams.get("person");
  // The same people resource the People and Clients tabs use, so the count follows their changes.
  const { data: team } = usePeople(org.id, { people, invites });

  // Admin's own action on every person, from the row's menu.
  const extras: PersonExtra[] = [
    {
      id: "reset_password",
      label: "Reset password",
      render: (p, dialog) => <ResetPasswordDialog orgId={org.id} userId={p.userId} displayName={p.name} {...dialog} />,
    },
  ];

  // Each tab switch is a history entry, so Back returns to the previous tab.
  function selectTab(next: unknown) {
    const nextTab = orgTabFrom(String(next));
    if (nextTab === tab) return;
    window.history.pushState(null, "", orgTabUrl(pathname, searchParams, { tab: nextTab }));
  }

  const current = team ?? { people, invites };
  const peopleCount = current.people.length;
  const clientCredits = new Map(usage.groups.client.filter((c) => c.key).map((c) => [c.key as string, c.credits]));
  const memberCredits = new Map(usage.groups.member.filter((m) => m.key).map((m) => [m.key as string, m.credits]));
  const open = (next: OrgTab) => window.history.pushState(null, "", orgTabUrl(pathname, searchParams, { tab: next }));

  return (
    <Tabs value={tab} onValueChange={selectTab}>
      {/* The shared line tabs with counts, as on every other admin page. */}
      <div className="mb-8 border-b border-border">
        <TabsList variant="line" aria-label="Agency sections" className={cn(COUNT_TABS_LIST, "justify-start self-start")}>
          <CountTabTrigger value="overview" label={ORG_TAB_LABEL.overview} />
          <CountTabTrigger value="usage" label={ORG_TAB_LABEL.usage} />
          <CountTabTrigger value="billing" label={ORG_TAB_LABEL.billing} />
          <CountTabTrigger value="people" label={ORG_TAB_LABEL.people} count={peopleCount} />
          <CountTabTrigger value="clients" label={ORG_TAB_LABEL.clients} count={clients.length} />
          <CountTabTrigger value="support" label={ORG_TAB_LABEL.support} />
        </TabsList>
      </div>

      {/* Overview: what Yuvabe needs at a glance (direction A). */}
      <TabsContent value="overview" className="animate-rise">
        <OverviewTab
          orgId={org.id}
          standing={standing}
          status={status}
          usage={usage}
          people={peopleCount}
          invites={current.invites.length}
          clients={clients.length}
          activity={activity}
          owner={owner}
          onOpenTab={open}
        />
      </TabsContent>

      {/* Usage: the owner's Usage dashboard for this agency, so Yuvabe reads the same numbers. */}
      <TabsContent value="usage" className="animate-rise">
        <UsageDashboard initial={usage} standing={standing} approval={null} side={null} orgId={org.id} />
      </TabsContent>

      <TabsContent value="billing" className="animate-rise">
        <BillingTab
          orgId={org.id}
          mode={org.billing_mode}
          planType={org.plan_type}
          monthlyLimit={org.monthly_credit_limit}
          grants={grants}
          log={billingLog}
          subscription={subscription}
          payments={payments}
        />
      </TabsContent>

      {/* People: the owner's Team page, with the owner's powers, plus Make owner and reset password. */}
      <TabsContent value="people" className="animate-rise">
        <TeamPeople
          orgId={org.id}
          clients={clients}
          initial={{ people, invites }}
          focusUserId={focusUserId}
          canMakeOwner
          extras={extras}
          creditsByUser={memberCredits}
          // A client opens in this page's Clients tab, not the agency's own Members page.
          clientHref={(c) => `/admin/orgs/${org.id}?tab=clients&client=${c.id}`}
        />
      </TabsContent>

      <TabsContent value="clients" className="animate-rise">
        <AdminClientsTab orgId={org.id} clients={clients} initial={{ people, invites }} canvases={canvases} credits={clientCredits} />
      </TabsContent>

      {/* Support activity: what a support operator did while impersonating this org —
          a read-only audit trail, kept separate from the org's own usage data above. */}
      <TabsContent value="support" className="animate-rise flex flex-col gap-8">
        <ImpersonationAudit orgId={org.id} initial={impersonationSessions} />
      </TabsContent>
    </Tabs>
  );
}
