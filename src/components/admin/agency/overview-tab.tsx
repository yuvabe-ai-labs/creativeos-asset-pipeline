"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PersonAvatar } from "@/components/shared/person-avatar";
import { BillingNotice } from "@/components/billing/owner/billing-notice";
import { UsageTiles } from "@/components/billing/owner/usage/usage-tiles";
import { usageTiles, type UsageStanding, type UsageTile } from "@/lib/billing/usage-standing";
import type { UsageOverview } from "@/lib/billing/usage-overview";
import { agencyNotice, type ActivityItem, type AgencyStatus } from "@/lib/admin/agency-overview";
import { ActivityList } from "./activity-list";
import { OverviewPlanCard } from "./overview-plan-card";

const n = (v: number) => Math.round(v).toLocaleString("en-IN");
const plural = (v: number, one: string, many: string) => `${n(v)} ${v === 1 ? one : many}`;

export type OverviewOwner = { name: string; email: string; joinedAt: string } | null;
type Tab = "usage" | "billing" | "people";

// Admin's agency page, Overview (direction A): what Yuvabe needs at a glance. One notice when
// something is wrong; the credits and this month's use as the owner's Usage page shows them; the
// team and clients; recent activity; the plan; the owner. Built from what the page already loads.
export function OverviewTab({
  orgId,
  standing,
  status,
  usage,
  people,
  invites,
  clients,
  activity,
  owner,
  onOpenTab,
}: {
  orgId: string;
  standing: UsageStanding;
  status: AgencyStatus;
  usage: UsageOverview;
  people: number;
  invites: number;
  clients: number;
  activity: ActivityItem[];
  owner: OverviewOwner;
  onOpenTab: (tab: Tab) => void;
}) {
  const notice = agencyNotice(standing, usage.total, usage.to);
  const tiles: UsageTile[] = [
    ...usageTiles(standing, usage, usage).slice(0, 2),
    { label: "People", value: n(people), sub: invites ? `${plural(invites, "invite", "invites")} waiting` : "No invites waiting" },
    { label: "Clients", value: n(clients), sub: `${plural(usage.runs, "AI run", "AI runs")} this month` },
  ];
  const joined = owner ? new Date(owner.joinedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : null;

  return (
    <div className="flex flex-col gap-6">
      {notice && <BillingNotice tone={notice.tone} title={notice.title}>{notice.body}</BillingNotice>}
      <UsageTiles tiles={tiles} />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card className="gap-1 p-5 shadow-card">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold tracking-tight">Recent activity</h2>
            <Button variant="link" className="h-auto px-0" onClick={() => onOpenTab("usage")}>See usage</Button>
          </div>
          <ActivityList items={activity} />
        </Card>
        <div className="flex flex-col gap-6">
          <OverviewPlanCard orgId={orgId} standing={standing} status={status} onOpenBilling={() => onOpenTab("billing")} />
          <Card className="gap-3 p-5 shadow-card">
            <h2 className="font-display text-base font-semibold tracking-tight">Owner</h2>
            {owner ? (
              <div className="flex items-center gap-3">
                <PersonAvatar name={owner.name} owner />
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{owner.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{owner.email} · joined {joined}</span>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">The owner hasn&apos;t signed up yet.</p>
            )}
            <Button variant="link" className="h-auto self-start px-0" onClick={() => onOpenTab("people")}>Everyone in the agency</Button>
          </Card>
        </div>
      </div>
    </div>
  );
}
