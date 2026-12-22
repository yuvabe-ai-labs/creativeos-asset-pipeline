import Link from "next/link";
import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { Button } from "@/components/ui/button";
import { makePath, reelRowLabel, reelsPath } from "@/lib/reels/constants";
import { reelGroup } from "@/lib/reels/rules";
import type { ReelRow } from "@/lib/reels/schema";
import { cn } from "@/lib/utils";

/** One reel in the Reels list. Everything it shows came with the list: a row asks for nothing.
 *  A reel with a clip made or being made opens on its clip; a Done reel can also be made again from its board. */
export function ReelListRow({ row, showBrand }: { row: ReelRow; showBrand: boolean }) {
  const failed = row.status === "failed" || (row.status === "ready" && row.clip === "failed");
  const facts = [showBrand ? row.clientName : null, `${row.productName} · ${row.conceptName}`, row.startedBy ? `Started by ${row.startedBy}` : null].filter(Boolean);
  const board = reelsPath(row.clientSlug, row.batchId, row.id);
  const hasClip = row.clip === "ready" || row.clip === "making";

  return (
    <li className="grid items-center gap-x-4 gap-y-2 py-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)_4.5rem_auto]">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate font-medium">{row.title}</span>
        <span className="truncate text-[0.8125rem] text-muted-foreground">{facts.join(" · ")}</span>
      </div>
      <span className={cn("text-[0.8125rem]", failed ? "font-medium text-destructive-text" : "text-muted-foreground")}>{reelRowLabel(row)}</span>
      <span className="text-muted-foreground" title="Spent on this reel so far"><AvatarCreditCost credits={row.credits} /></span>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {reelGroup(row) === "done" && (
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={board} />}>Make it again</Button>
        )}
        {hasClip ? (
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={makePath(row.clientSlug, row.batchId, row.id)} />}>Open reel</Button>
        ) : (
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={board} />}>Open board</Button>
        )}
      </div>
    </li>
  );
}
