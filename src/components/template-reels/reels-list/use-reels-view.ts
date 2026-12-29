import { reelGroup } from "@/lib/reels/rules";
import type { ReelGroup, ReelRow } from "@/lib/reels/schema";

/** The list's groups, in the order shown. Done holds the reels with a clip made. */
const GROUPS: Array<{ group: ReelGroup; title: string }> = [
  { group: "needs_you", title: "Needs you" },
  { group: "working", title: "The app is working" },
  { group: "done", title: "Done" },
];

/** The Reels list as shown: grouped by who has to act next, a group with
 *  nothing in it left out. The rows keep the order given (newest first). One pass, no request. */
export function groupReels(rows: ReelRow[]): Array<{ group: ReelGroup; title: string; rows: ReelRow[] }> {
  return GROUPS
    .map((g) => ({ ...g, rows: rows.filter((r) => reelGroup(r) === g.group) }))
    .filter((g) => g.rows.length > 0);
}
