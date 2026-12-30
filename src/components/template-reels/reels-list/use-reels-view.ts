import type { ProductInProgress } from "@/lib/products/progress";
import { reelGroup } from "@/lib/reels/rules";
import type { ReelGroup, ReelRow } from "@/lib/reels/schema";

/** The list's groups, in the order shown. Done holds the reels with a clip made. */
const GROUPS: Array<{ group: ReelGroup; title: string }> = [
  { group: "needs_you", title: "Needs you" },
  { group: "working", title: "The app is working" },
  { group: "done", title: "Done" },
];

/** The Reels list as shown: grouped by who has to act next, a group with nothing in it left out.
 *  A product being added sits in the same groups as the reels, before them: it is earlier on the
 *  way to a reel. The rows keep the order given (newest first). One pass, no request. */
export function groupReels(rows: ReelRow[], products: readonly ProductInProgress[] = []): Array<{ group: ReelGroup; title: string; rows: ReelRow[]; products: ProductInProgress[] }> {
  return GROUPS
    .map((g) => ({ ...g, rows: rows.filter((r) => reelGroup(r) === g.group), products: products.filter((p) => p.group === g.group) }))
    .filter((g) => g.rows.length + g.products.length > 0);
}
