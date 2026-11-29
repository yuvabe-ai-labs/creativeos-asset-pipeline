import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { GrantDialog } from "@/components/admin/billing/grant-dialog";
import { formatRupees } from "@/lib/billing/pricing";
import type { UsageStanding } from "@/lib/billing/usage-standing";
import type { AgencyStatus } from "@/lib/admin/agency-overview";
import { AgencyStatusBadge } from "./agency-status-badge";

const n = (v: number) => Math.round(v).toLocaleString("en-IN");
const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

function lines(s: UsageStanding): { title: string; line: string } {
  if (s.mode === "managed") return { title: "Managed by Yuvabe", line: s.limit === null ? "No monthly limit. The agency never pays." : `Monthly limit ${n(s.limit)}. The agency never pays.` };
  const p = s.plan;
  if (!p) return { title: "No plan yet", line: s.summary.left > 0 ? `${n(s.summary.left)} free credits left` : "The owner picks a plan in CreativeOS." };
  const price = p.amountMinor !== null ? `${formatRupees(p.amountMinor)} a month + GST` : "Monthly plan";
  const when = !p.endsAt ? "" : p.status === "cancelling" ? ` · ends ${day(p.endsAt)}` : p.status === "payment_due" ? " · payment due" : ` · renews ${day(p.endsAt)}`;
  return { title: p.planName ?? "Plan", line: `${price}${when}` };
}

// The plan (or managed limit) on the agency's Overview, with the one money action Yuvabe takes most.
export function OverviewPlanCard({ orgId, standing, status, onOpenBilling }: { orgId: string; standing: UsageStanding; status: AgencyStatus; onOpenBilling: () => void }) {
  const { title, line } = lines(standing);
  return (
    <Card className="gap-3 p-5 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-display text-base font-semibold tracking-tight">{title}</h2>
        <AgencyStatusBadge status={status} />
      </div>
      <p className="text-sm text-muted-foreground">{line}</p>
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <Button variant="link" className="h-auto px-0" onClick={onOpenBilling}>Open billing</Button>
        {standing.mode === "managed" ? (
          <Button variant="outline" size="sm" onClick={onOpenBilling}>Change limit</Button>
        ) : (
          <GrantDialog orgId={orgId} defaultKind="admin" trigger={<Button variant="outline" size="sm"><Plus className="size-4" strokeWidth={1.5} />Add credits</Button>} />
        )}
      </div>
    </Card>
  );
}
