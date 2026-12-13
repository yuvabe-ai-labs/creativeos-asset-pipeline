"use client";

import Link from "next/link";
import { useReturnHref } from "@/hooks/use-return-path";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useCancelPlan } from "@/hooks/queries/billing";
import type { LiveSubscription } from "@/lib/db/billing-subscriptions";
import { formatRupees } from "@/lib/billing/pricing";
import { ownerRenewalLine } from "@/lib/billing/plan-move-copy";
import { ApiError } from "@/services/read-json";
import { formatLastDay } from "@/lib/billing/dates";
import { GatedButton } from "@/components/permissions/gated-button";
import { ConfirmStepDialog } from "./confirm-step-dialog";

const day =(iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

function PlanCard({ badge, children }: { badge?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="gap-3 p-5 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-base font-semibold tracking-tight">Plan</h2>
        {badge}
      </div>
      {children}
    </Card>
  );
}

// The owner's plan in the Usage page's side column (D582, D597): which plan, when it renews or ends,
// and Change plan / Cancel plan. No plan: one way to pick one. A due payment is marked here; its
// Pay now is the page's notice.
/** What Cancel plan does, said before it is pressed. With a payment due there is no paid month
 *  left, so the plan ends at once (D585); otherwise it works until the paid month ends. */
export function cancelPlanText(status: LiveSubscription["status"], end: string | null): string {
  if (status === "payment_due") return "Your plan ends now, because this month's payment hasn't gone through. There's no refund. Everything you made stays.";
  return `You won't be charged again, and there's no refund. Your plan and its credits work until ${end ?? "the paid month ends"}. After that, pick a plan to keep making things; until then you can top up. Everything you made stays.`;
}

/** Why Pick a plan waits on a cancelled plan: nothing more is charged, and a new plan can start
 *  once this one ends. Top-ups work meanwhile. */
export function pickAfterCancelText(end: string | null): string {
  return `Your plan won't renew, so you won't be charged again. You can pick a plan once it ends${end ? ` after ${end}` : ""}. Until then, top up if you need more credits.`;
}

export function PlanSummary({ subscription }: { subscription: LiveSubscription | null }) {
  const router = useRouter();
  const returnHref = useReturnHref();
  const cancel = useCancelPlan();
  const paid = subscription && subscription.status !== "created" ? subscription : null;

  if (!paid) {
    return (
      <PlanCard>
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium">No plan yet</span>
          <span className="text-sm text-muted-foreground">Pick a monthly plan. Its credits are added as soon as the payment goes through.</span>
        </div>
        <Button className="w-fit" variant="outline" size="sm" nativeButton={false} render={<Link href={returnHref("/billing/plans")} />}>See plans</Button>
      </PlanCard>
    );
  }

  // The last day the plan works, as the credits list and the tiles say it (D601).
  const end = paid.currentPeriodEnd ? formatLastDay(paid.currentPeriodEnd) : null;
  // Ending because a new price waits for approval, not because the owner cancelled (D595).
  const approval = paid.approval;
  const line =
    paid.status === "cancelling" && approval
      ? approval.state === "asked"
        ? `Ends ${day(approval.endsAt)} unless you approve the new price.`
        : `Continues ${approval.startsAt ? `on ${day(approval.startsAt)}` : "soon"} at the new price.`
    : paid.status === "cancelling" ? `Cancelled. Works until ${end ?? "the paid month ends"}. You won't be charged again.`
    : paid.status === "payment_due" ? "AI runs are paused until the payment goes through."
    : ownerRenewalLine(paid.planName, paid.currentPeriodEnd, paid.next);
  const badge =
    paid.status === "payment_due" ? <Badge variant="destructive">Payment due</Badge>
    : paid.status === "cancelling" && approval?.state === "asked" ? <Badge variant="outline">New price to approve</Badge>
    : paid.status === "cancelling" && !approval ? <Badge variant="outline">Cancelled</Badge>
    : null;

  return (
    <PlanCard badge={badge}>
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{paid.planName ?? "Your plan"}</span>
        {paid.amountMinor !== null && paid.credits !== null && (
          <span className="text-sm text-muted-foreground">
            {formatRupees(paid.amountMinor)} a month + GST · {paid.credits.toLocaleString("en-IN")} credits every month
          </span>
        )}
        <span className="text-sm text-muted-foreground">{line}</span>
      </div>
      {(paid.status !== "cancelling" || approval) && (
        <div className="flex flex-wrap gap-2">
          {paid.status !== "cancelling" && <Button variant="outline" size="sm" nativeButton={false} render={<Link href={returnHref("/billing/plans")} />}>Change plan</Button>}
          <ConfirmStepDialog
            trigger={<Button variant="ghost" size="sm">Cancel plan</Button>}
            title="Cancel your plan?"
            description={cancelPlanText(paid.status, end)}
            confirmLabel="Cancel plan"
            onConfirm={async () => {
              try {
                await cancel.mutateAsync();
                router.refresh();
                return null;
              } catch (e) {
                return e instanceof ApiError ? e.message : "Could not cancel the plan.";
              }
            }}
          />
        </div>
      )}
      {paid.status === "cancelling" && !approval && (
        <GatedButton allowed variant="outline" size="sm" className="w-fit" disabled disabledReason={pickAfterCancelText(end)} triggerClassName="inline-block w-fit">
          Pick a plan
        </GatedButton>
      )}
    </PlanCard>
  );
}
