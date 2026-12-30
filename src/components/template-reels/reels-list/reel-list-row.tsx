import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { reelRowLabel, reelsPath } from "@/lib/reels/constants";
import type { ReelRow } from "@/lib/reels/schema";
import { ListRowShell } from "./list-row-shell";

/** One reel in the Reels list. It opens on its board, where its clip is made and shown. */
export function ReelListRow({ row, showBrand }: { row: ReelRow; showBrand: boolean }) {
  // A clip that failed, or a made clip whose finish failed (D728): both read "Needs a fix".
  const failed = row.status === "failed" || (row.status === "ready" && (row.clip === "failed" || (row.clip === "ready" && row.finish === "failed")));
  return (
    <ListRowShell
      title={row.title}
      facts={[showBrand ? row.clientName : null, `${row.productName} · ${row.conceptName}`, row.startedBy ? `Started by ${row.startedBy}` : null]}
      label={reelRowLabel(row)}
      failed={failed}
      cost={<span className="text-muted-foreground" title="Spent on this reel so far"><AvatarCreditCost credits={row.credits} /></span>}
      href={reelsPath(row.clientSlug, row.batchId, row.id)}
      action={row.clip !== null ? "Open reel" : "Open board"}
    />
  );
}
