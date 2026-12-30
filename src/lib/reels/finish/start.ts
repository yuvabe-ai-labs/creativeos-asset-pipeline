import "server-only";
import { tasks } from "@trigger.dev/sdk";
import { claimFinish, failFinishIfLive, getReelFinishSettings, setReelCaptions } from "@/lib/db/reel-finishes";
import { getReel } from "@/lib/db/reels";
import { FINISH_FAILED, REEL_FINISH_TASK, type FinishAction } from "../constants";
import type { ClipShape } from "../schema";
import type { FinishPayload } from "./run";

// Starting a clip's finish (D724): by itself when the clip is made, again on Try again after a
// finish that failed, and on the ways out of a reel the check stopped (D732). The clip is claimed
// in one write before its task starts, so two starts at once make one finish. No start here
// charges anything, and none listens again: the heard words stay on the finish.

type Deps = { trigger?: typeof tasks.trigger };

/** "wide": only an upright clip is finished, and nothing is written. "busy": a live run already holds this clip.
 *  Throws when the task could not be started; the finish it claimed is then failed, so Try again shows. */
export async function startReelFinish(
  args: { orgId: string; clientId: string; reelId: string; versionId: string; clipUrl: string; shape: ClipShape },
  deps: Deps = {},
  /** `kept`: finish it with the faults the check found. `redo`: a finished reel may be finished again. */
  opts: { kept?: boolean; redo?: boolean } = {},
): Promise<"started" | "wide" | "busy"> {
  if (args.shape !== "9:16") return "wide";
  const trigger = deps.trigger ?? tasks.trigger;
  const token = await claimFinish({ orgId: args.orgId, reelId: args.reelId, versionId: args.versionId }, opts);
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

export type FinishPress = "started" | "busy" | "wide" | "done" | "making" | "no-clip" | "missing"
  | "stopped" | "not-stopped" | "captions-off-already" | "captions-on-already";

/** A press under the reel's newest ready clip, and only that one (older versions are read-only).
 *  - `retry` (Try again): any finish that is not done. Not a stopped one: it would stop again.
 *  - `keep` (Keep it anyway): only a stopped one. Its file is made with the faults in it.
 *  - `captions-off`: writes the reel's setting, then runs the finish again so the clip is left as made.
 *  - `captions-on`: clears the setting, then finishes the reel again. It may stop again. */
export async function startFinishOfNewest(args: { orgId: string; clientId: string; reelId: string }, action: FinishAction = "retry", deps: Deps = {}): Promise<FinishPress> {
  const reel = await getReel(args.clientId, args.reelId);
  if (!reel) return "missing";
  if (reel.clips.some((c) => c.status === "making")) return "making";
  const newest = [...reel.clips].reverse().find((c) => c.status === "ready" && c.videoUrl);
  if (!newest?.videoUrl) return "no-clip";
  const status = newest.finish?.status ?? null;
  const start = (opts: { kept?: boolean; redo?: boolean } = {}) =>
    startReelFinish({ ...args, versionId: newest.id, clipUrl: newest.videoUrl!, shape: newest.shape }, deps, opts);

  if (action === "retry") return status === "done" ? "done" : status === "stopped" ? "stopped" : start();
  if (action === "keep") return status === "stopped" ? start({ kept: true }) : "not-stopped";

  if (newest.shape !== "9:16") return "wide";
  if (status === "working") return "busy";
  const off = action === "captions-off";
  const { captionsOff } = await getReelFinishSettings(args.reelId);
  if (captionsOff === off) return off ? "captions-off-already" : "captions-on-already";
  await setReelCaptions(args.clientId, args.reelId, off);
  return start({ redo: true });
}
