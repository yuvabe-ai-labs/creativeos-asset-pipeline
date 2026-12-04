"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useChangePlan } from "@/hooks/queries/billing";
import { useBillingCheckout } from "@/hooks/use-billing-checkout";
import type { OfferPrice } from "@/lib/db/billing-owner";
import type { LiveSubscription } from "@/lib/db/billing-subscriptions";
import { POPULAR_PLAN_NAME } from "@/lib/billing/constants";
import { ApiError } from "@/services/read-json";
import { PlanCardFace } from "@/components/billing/plan-card-face";
import { CheckoutStatusLine } from "./checkout-status-line";
import { CheckoutDoneDialog } from "./checkout-done-dialog";
import { CheckoutHandoff } from "./checkout-handoff";
import { OpeningLabel } from "./opening-label";
import { ConfirmStepDialog } from "./confirm-step-dialog";
import { cn } from "@/lib/utils";

const EASE = "duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)]";

// The plan being considered rises with a soft purple halo; the others rest. Asked for on this page
// (the "Plans – one row" design), so it lifts more than the system's barely-there card hover.
const card = cn("flex flex-col gap-0 py-0 transition-[translate,box-shadow] motion-reduce:transition-none", EASE);
const raised = "-translate-y-3 shadow-[0_22px_48px_color-mix(in_oklab,var(--primary)_18%,transparent)] motion-reduce:translate-y-0";

// Its step reads quietly (purple outline) until its card is the raised one, then fills purple.
const pickButton = (active: boolean) =>
  cn(
    "w-full transition-colors",
    EASE,
    active
      ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground"
      : "border-primary/30 text-primary hover:bg-primary/5 hover:text-primary",
  );

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : null);

const isPopular = (p: OfferPrice) => p.name.trim().toLowerCase() === POPULAR_PLAN_NAME.toLowerCase();

// The owner's plans page (D582): the same cards Admin sees, each with one clear step. No plan:
// Pick this plan (pays now). On a plan: Current, or Change to this from the next payment.
export function PlansGrid({ plans, subscription }: { plans: OfferPrice[]; subscription: LiveSubscription | null }) {
  const router = useRouter();
  const { buyPlan, busy, stage, target, status, paid: paidCheckout, closePaid } = useBillingCheckout();
  const change = useChangePlan();
  // The card under the pointer or holding focus; with neither, the popular plan stays raised.
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const paid = subscription && subscription.status !== "created" ? subscription : null;

  if (plans.length === 0) return <p className="text-sm text-muted-foreground">No plans to pick yet. Yuvabe will add them soon.</p>;

  // At rest the raised card is the agency's own plan once it has one, else the popular plan, which
  // is only pointed out to an agency still choosing.
  const activeId = hovered ?? focused ?? (paid ? paid.priceId : plans.find(isPopular)?.priceId) ?? null;

  return (
    <div className="flex flex-col gap-6">
      {/* One row of plans on a wide screen; stacked on a phone. Top room for the raised card. */}
      <div className="grid grid-cols-1 gap-5 pt-3 md:grid-cols-3">
        {plans.map((p) => {
          const current = paid?.priceId === p.priceId;
          // Only a change Razorpay has agreed to is shown as coming (D593).
          const next = paid?.next?.state === "scheduled" && paid.next.priceId === p.priceId;
          const active = activeId === p.priceId;
          return (
            <Card
              key={p.priceId}
              onMouseEnter={() => setHovered(p.priceId)}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => setFocused(p.priceId)}
              onBlur={() => setFocused(null)}
              className={cn(card, active ? raised : "shadow-card")}
            >
              <PlanCardFace
                name={p.name}
                amountMinor={p.amountMinor}
                credits={p.credits}
                monthly
                description={p.description}
                badge={
                  current ? (
                    <Badge variant="outline">Your plan</Badge>
                  ) : next ? (
                    <Badge variant="outline">From next payment</Badge>
                  ) : !paid && isPopular(p) ? (
                    <Badge variant="outline" className="gap-1 border-primary/30 text-primary">
                      {/* Filled on purpose (asked for, as in the design), an exception to the no-fill icon rule. */}
                      <Star aria-hidden strokeWidth={1.5} className="size-3 fill-primary" />
                      Popular
                    </Badge>
                  ) : undefined
                }
              />
              <div className="border-t border-border px-5 py-3">
                {current || next ? (
                  <Button className="w-full" variant="secondary" disabled>{current ? "Current plan" : "Starts with your next payment"}</Button>
                ) : paid ? (
                  <ConfirmStepDialog
                    trigger={<Button className={pickButton(active)} variant="outline" disabled={busy || paid.status === "cancelling"}>Change to {p.name}</Button>}
                    title={`Change to ${p.name}?`}
                    description={`${p.name} starts with your next payment${paid.currentPeriodEnd ? ` on ${day(paid.currentPeriodEnd)}` : ""}. Until then you keep your current plan and its credits.`}
                    confirmLabel={`Change to ${p.name}`}
                    onConfirm={async () => {
                      try {
                        await change.mutateAsync(p.priceId);
                        router.refresh();
                        return null;
                      } catch (e) {
                        return e instanceof ApiError ? e.message : "Could not change the plan.";
                      }
                    }}
                  />
                ) : (
                  <Button className={pickButton(active)} variant="outline" disabled={busy} aria-busy={target === p.priceId} onClick={() => void buyPlan(p.priceId, p.name)}>
                    {target === p.priceId ? <OpeningLabel /> : `Pick ${p.name}`}
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      <CheckoutStatusLine status={status} />
      <CheckoutDoneDialog paid={paidCheckout} onClose={closePaid} />
      <CheckoutHandoff stage={stage} />
      <p className="text-center text-xs text-muted-foreground">Prices are before 18% GST. Plans renew every month until you cancel. Cancel any time; your plan works until the paid month ends.</p>
    </div>
  );
}
