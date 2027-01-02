import "server-only";
import { listWaitingReelIds } from "@/lib/db/reel-finishes";
import { startFinishIfWaiting } from "./start";

// A brand without a logo gets its reels finished with no end card, and they wait under Needs you
// (D740). Once it has one, whoever added it and wherever, every reel that waits is finished again.

/** Finishes again every reel of this brand whose newest finish waits for a logo. Never throws: what
 *  could not be started is logged. Returns how many were started. The list names any reel with a waiting
 *  finish, an older version's too; startFinishIfWaiting reads the reel and leaves alone one that does not wait now. */
export async function finishWaitingReels(args: { orgId: string; clientId: string }, deps: Parameters<typeof startFinishIfWaiting>[1] = {}): Promise<number> {
  const errorOf = (e: unknown) => (e instanceof Error ? e.message : e);
  let reelIds: string[];
  try {
    reelIds = await listWaitingReelIds(args.clientId);
  } catch (e) {
    console.error("[reel-finish] could not read which reels wait for a logo", { clientId: args.clientId, error: errorOf(e) });
    return 0;
  }
  const results = await Promise.allSettled(reelIds.map((reelId) => startFinishIfWaiting({ ...args, reelId }, deps)));
  results.forEach((r, i) => {
    const reelId = reelIds[i];
    if (r.status === "rejected") console.error("[reel-finish] a reel waiting for a logo could not be started", { reelId, error: errorOf(r.reason) });
    else if (r.value !== "started" && r.value !== "not-waiting") console.error("[reel-finish] a reel waiting for a logo was not started", { reelId, result: r.value });
  });
  return results.filter((r) => r.status === "fulfilled" && r.value === "started").length;
}
