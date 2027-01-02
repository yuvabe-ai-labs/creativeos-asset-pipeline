import "server-only";
import { tasks } from "@trigger.dev/sdk";
import { claimFinish, failFinishIfLive } from "@/lib/db/reel-finishes";
import { getReel } from "@/lib/db/reels";
import { FINISH_FAILED, REEL_FINISH_TASK, type FinishAction } from "../constants";
import { finishIsCurrent } from "../rules";
import type { ClipShape, Reel } from "../schema";
import type { FinishPayload } from "./run";

// Starting a clip's finish (D724): by itself when the clip is made, again on Try again after a
// finish that failed, and on Finish again after the reel's settings changed (D734). The clip is claimed
// in one write before its task starts, so two starts at once make one finish. No start here
// charges anything, and none listens again: the heard words stay on the finish.

type Deps = { trigger?: typeof tasks.trigger };

/** "wide": only an upright clip is finished, and nothing is written. "busy": a live run already holds this clip.
 *  `redo`: a finish that is done may be made again, and keeps its file until the new one is made.
 *  Throws when the task could not be started; the finish it claimed is then failed, so Try again
 *  shows, or put back to finished when it still has its earlier file. */
export async function startReelFinish(
  args: { orgId: string; clientId: string; reelId: string; versionId: string; clipUrl: string; shape: ClipShape },
  deps: Deps = {},
  opts: { redo?: boolean } = {},
): Promise<"started" | "wide" | "busy"> {
  if (args.shape !== "9:16") return "wide";
  const trigger = deps.trigger ?? tasks.trigger;
  const token = await claimFinish({ orgId: args.orgId, reelId: args.reelId, versionId: args.versionId }, { redo: opts.redo === true });
  if (!token) return "busy";
  const payload: FinishPayload = { reelId: args.reelId, clientId: args.clientId, versionId: args.versionId, clipUrl: args.clipUrl, token };
  // REEL_FINISH_MACHINE: set on a Trigger.dev project to try another machine size without a deploy.
  const machine = process.env.REEL_FINISH_MACHINE;
  try {
    await trigger(REEL_FINISH_TASK, payload, machine ? ({ machine } as Parameters<typeof tasks.trigger>[2]) : undefined);
  } catch (e) {
    await failFinishIfLive(args.versionId, token, FINISH_FAILED).catch(() => {});
    throw e;
  }
  return "started";
}

export type FinishPress = "started" | "busy" | "wide" | "done" | "same" | "making" | "no-clip" | "missing";

const newestReady = (reel: Reel) => [...reel.clips].reverse().find((c) => c.status === "ready" && c.videoUrl);

/** A press under the reel's newest ready clip, and only that one (older versions are read-only).
 *  `retry`, Try again: any finish that is not done. `again`, Finish again: also a done one, unless
 *  the finished file is what a finish made now would give, its caption style, transitions and end
 *  card ("same"), or it is being finished ("busy").
 *  A finished reel whose transitions were never chosen is not "same" while a tile is on (D740).
 *  The run reads the reel's settings itself when it starts, so the last saved style is the one made. */
export async function startFinishOfNewest(args: { orgId: string; clientId: string; reelId: string }, action: FinishAction = "retry", deps: Deps = {}): Promise<FinishPress> {
  const reel = await getReel(args.clientId, args.reelId);
  return reel ? finishNewestOf(reel, args, action, deps) : "missing";
}

/** Finish again, pressed by nobody (D740): the brand has a logo now. Only for a reel that waits for one
 *  as it is now: its newest clip's finish is the one that waits, and its end card has been neither
 *  turned off nor given the brand's name since. Any other reel is "not-waiting" and is left alone. */
export async function startFinishIfWaiting(args: { orgId: string; clientId: string; reelId: string }, deps: Deps = {}): Promise<FinishPress | "not-waiting"> {
  const reel = await getReel(args.clientId, args.reelId);
  if (!reel) return "missing";
  const finish = newestReady(reel)?.finish;
  const waits = finish?.status === "done" && finish.end?.state === "waiting" && reel.finishSettings.endCard !== "none" && !reel.finishSettings.useName;
  return waits ? finishNewestOf(reel, args, "again", deps) : "not-waiting";
}

async function finishNewestOf(reel: Reel, args: { orgId: string; clientId: string; reelId: string }, action: FinishAction, deps: Deps): Promise<FinishPress> {
  if (reel.clips.some((c) => c.status === "making")) return "making";
  const newest = newestReady(reel);
  if (!newest?.videoUrl) return "no-clip";
  const clip = { ...args, versionId: newest.id, clipUrl: newest.videoUrl, shape: newest.shape };
  if (action === "again") {
    if (newest.finish?.status === "working") return "busy";
    const done = newest.finish?.status === "done" ? newest.finish : null;
    // A reel whose transitions were never chosen is made again in the same look (D740).
    if (done?.madeWith && finishIsCurrent({ settings: done.madeWith, end: done.end, owesTransitions: done.owesTransitions }, { settings: reel.finishSettings, words: reel.endWords, hasLogo: reel.brand.hasLogo })) return "same";
    return startReelFinish(clip, deps, { redo: true });
  }
  if (newest.finish?.status === "done") return "done";
  return startReelFinish(clip, deps);
}
