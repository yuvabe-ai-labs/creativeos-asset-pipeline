import { badgeVariants } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { AgencyStatus } from "@/lib/admin/agency-overview";

const TONE: Record<AgencyStatus["tone"], string> = {
  ok: "border-success/30 bg-success/10 text-success-text",
  bad: "border-destructive/30 bg-destructive/10 text-destructive-text",
  brand: "border-primary/25 bg-primary/5 text-primary",
  muted: "",
};

// How the agency stands, beside its name on Admin's agency page. A span with the Badge's look, so it
// can sit inside the header's line of text.
export function AgencyStatusBadge({ status }: { status: AgencyStatus }) {
  return <span className={cn(badgeVariants({ variant: "outline" }), TONE[status.tone])}>{status.label}</span>;
}
