import { reelGroup } from "@/lib/reels/rules";
import type { ReelGroup, ReelRow } from "@/lib/reels/schema";

export type Whose = "mine" | "everyone";

/** The list's groups, in the order shown. Done fills once reels can be made (Make it). */
const GROUPS: Array<{ group: ReelGroup; title: string }> = [
  { group: "needs_you", title: "Needs you" },
  { group: "working", title: "The app is working" },
  { group: "done", title: "Done" },
];

/** The Reels list as shown: Mine or Everyone, grouped by who has to act next, a group with
 *  nothing in it left out. The rows keep the order given (newest first). One pass, no request. */
export function groupReels(rows: ReelRow[], whose: Whose): Array<{ group: ReelGroup; title: string; rows: ReelRow[] }> {
  const shown = whose === "mine" ? rows.filter((r) => r.mine) : rows;
  return GROUPS
    .map((g) => ({ ...g, rows: shown.filter((r) => reelGroup(r.status) === g.group) }))
    .filter((g) => g.rows.length > 0);
}
