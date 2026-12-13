import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { requireBillingOwner } from "@/lib/billing/owner-page";
import { getOwnerBilling } from "@/lib/db/billing-owner";
import { PlansGrid } from "@/components/billing/owner/plans-grid";
import { RefreshOnBillingChange } from "@/components/billing/owner/refresh-on-billing-change";
import { withReturn } from "@/lib/billing/return-path";

export const dynamic = "force-dynamic";
export const metadata = { title: "Plans · CreativeOS" };

// The owner's plans (D582): the same cards as Admin › Plans and prices, to pick or change a plan.
export default async function BillingPlansPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  const orgId = await requireBillingOwner();
  const billing = await getOwnerBilling(orgId);
  if (!billing || billing.mode !== "plans") notFound();
  const freeLeft = billing.grants.filter((g) => g.kind === "free").reduce((s, g) => s + g.left, 0);
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-14">
      <RefreshOnBillingChange />
      <Link href={withReturn("/billing", from)} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" strokeWidth={1.5} aria-hidden />
        Usage
      </Link>
      <div className="mt-6 mb-10 flex flex-col gap-2">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Plans</h1>
        <p className="text-sm text-muted-foreground">
          Every plan renews monthly with new credits.
          {freeLeft > 0 ? " Your free credits are used first, and stay until they end." : ""}
        </p>
      </div>
      <PlansGrid plans={billing.plans} subscription={billing.subscription} />
    </main>
  );
}
