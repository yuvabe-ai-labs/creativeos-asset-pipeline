"use client";

import { Card } from "@/components/ui/card";
import { CreditLimitEditor } from "@/app/admin/orgs/[id]/credit-limit-editor";
import type { BillingMode, OpenGrant } from "@/lib/billing/grants";
import type { BillingLogEntry, BillingLogPage } from "@/lib/db/billing-admin";
import type { LiveSubscription } from "@/lib/db/billing-subscriptions";
import { PlanLine } from "./plan-line";
import { BillingModeHeader } from "./billing-mode-card";
import { GrantsPanel } from "./grants-card";
import { BillingLog } from "./billing-log-card";
import { PaymentsCard } from "@/components/billing/owner/payments-card";
import type { OwnerPaymentsPage } from "@/lib/db/billing-owner";

/** The plan ended because its new price wasn't approved (D595): the newest price entry says so. */
function endedNotApproved(entries: BillingLogEntry[]): { endsAt: string | null } | null {
  const last = entries.find((e) => e.action === "price_not_approved" || e.action === "price_approved" || e.action === "plan_move");
  if (last?.action !== "price_not_approved") return null;
  return { endsAt: typeof last.after?.ends_at === "string" ? last.after.ends_at : null };
}

// The admin agency page's Billing tab (spec 2026-11-20-admin-agency-billing-design.md, direction A):
// how the agency is billed, its limit (managed) or its plan and credits (paying) with the agency's
// payments under them, the owner's own payments card, and the log of every change beside them.
export function BillingTab({
  orgId,
  mode,
  planType,
  monthlyLimit,
  grants,
  log,
  subscription = null,
  payments,
}: {
  orgId: string;
  mode: BillingMode;
  planType: string;
  monthlyLimit: number | null;
  grants: OpenGrant[];
  log: BillingLogPage;
  subscription?: LiveSubscription | null;
  payments: OwnerPaymentsPage;
}) {
  const card = (
    // One card: how the agency is billed, then its limit (managed) or its plan and credits (paying).
    <Card className="gap-0 divide-y divide-border py-0 shadow-card">
      <BillingModeHeader orgId={orgId} mode={mode} planType={planType} />
      {mode === "managed" ? (
        <div className="flex flex-col gap-3 p-6">
          <span className="text-sm font-medium">Monthly credit limit</span>
          <CreditLimitEditor orgId={orgId} initial={monthlyLimit} />
        </div>
      ) : (
        <>
          <PlanLine subscription={subscription} endedNotApproved={subscription ? null : endedNotApproved(log.entries)} />
          <GrantsPanel orgId={orgId} grants={grants} hasPaidPlan={!!subscription && subscription.status !== "created"} />
        </>
      )}
    </Card>
  );
  if (mode === "managed") {
    return (
      <div className="flex flex-col gap-6">
        {card}
        <BillingLog orgId={orgId} initial={log} />
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-6">
        {card}
        <PaymentsCard initial={payments} orgId={orgId} />
      </div>
      <BillingLog orgId={orgId} initial={log} />
    </div>
  );
}
