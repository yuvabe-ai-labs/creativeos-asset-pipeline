import Link from "next/link";
import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { Button } from "@/components/ui/button";
import { REEL_STATE_LABEL, reelsPath } from "@/lib/reels/constants";
import type { ReelRow } from "@/lib/reels/schema";
import { cn } from "@/lib/utils";

/** One reel in the Reels list. Everything it shows came with the list: a row asks for nothing. */
export function ReelListRow({ row, showBrand }: { row: ReelRow; showBrand: boolean }) {
  const failed = row.status === "failed";
  const facts = [showBrand ? row.clientName : null, `${row.productName} · ${row.conceptName}`, row.startedBy ? `Started by ${row.startedBy}` : null].filter(Boolean);

  return (
    <li className="grid items-center gap-x-4 gap-y-2 py-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)_4.5rem_auto]">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate font-medium">{row.title}</span>
        <span className="truncate text-[0.8125rem] text-muted-foreground">{facts.join(" · ")}</span>
      </div>
      <span className={cn("text-[0.8125rem]", failed ? "font-medium text-destructive-text" : "text-muted-foreground")}>
        {failed ? row.error ?? REEL_STATE_LABEL.failed : REEL_STATE_LABEL[row.status]}
      </span>
      <span className="text-muted-foreground" title="Spent on this reel so far"><AvatarCreditCost credits={row.credits} /></span>
      <Button variant="outline" size="sm" nativeButton={false} render={<Link href={reelsPath(row.clientSlug, row.batchId, row.id)} />}>Open board</Button>
    </li>
  );
}
