import Link from "next/link";
import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { Button } from "@/components/ui/button";
import { reelRowLabel, reelsPath } from "@/lib/reels/constants";
import type { ReelRow } from "@/lib/reels/schema";
import { cn } from "@/lib/utils";

/** One reel in the Reels list. Everything it shows came with the list: a row asks for nothing.
 *  It opens on its board, where its clip is made and shown. */
export function ReelListRow({ row, showBrand }: { row: ReelRow; showBrand: boolean }) {
  // A clip that failed, or a made clip whose finish failed (D728): both read "Needs a fix".
  const failed = row.status === "failed" || (row.status === "ready" && (row.clip === "failed" || (row.clip === "ready" && row.finish === "failed")));
  const facts = [showBrand ? row.clientName : null, `${row.productName} · ${row.conceptName}`, row.startedBy ? `Started by ${row.startedBy}` : null].filter(Boolean);
  const board = reelsPath(row.clientSlug, row.batchId, row.id);
  const hasClip = row.clip !== null;

  return (
    <li className="grid items-center gap-x-4 gap-y-2 py-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)_4.5rem_auto]">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate font-medium">{row.title}</span>
        <span className="truncate text-[0.8125rem] text-muted-foreground">{facts.join(" · ")}</span>
      </div>
      <span className={cn("text-[0.8125rem]", failed ? "font-medium text-destructive-text" : "text-muted-foreground")}>{reelRowLabel(row)}</span>
      <span className="text-muted-foreground" title="Spent on this reel so far"><AvatarCreditCost credits={row.credits} /></span>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href={board} />}>{hasClip ? "Open reel" : "Open board"}</Button>
      </div>
    </li>
  );
}
