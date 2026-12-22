import "server-only";
import { tasks } from "@trigger.dev/sdk";
import { claimReel, insertReels, setReelRunId, setReelStatus } from "@/lib/db/reels";
import type { ClientProduct } from "@/lib/products/schema";
import type { TemplateConcept } from "@/lib/templates/schema";
import { BOARD_NOT_STARTED, REEL_BOARD_TASK, REEL_BUSY } from "../constants";
import type { ReelIdea } from "../schema";
import type { BoardPayload } from "./run";

// Starting boards (D692). Each reel gets its own background task, so one failing never holds up
// another. The cost check comes before this, in the route: nothing here decides about credits.

type Deps = { trigger?: typeof tasks.trigger };

/** Something is already writing or drawing this reel. */
export class ReelBusyError extends Error {
  constructor() {
    super(REEL_BUSY);
    this.name = "ReelBusyError";
  }
}

/** Starts one reel's task. A task that can't be started leaves the reel needing a fix; false then. */
async function startBoard(payload: BoardPayload, trigger: NonNullable<Deps["trigger"]>): Promise<boolean> {
  try {
    const run = await trigger(REEL_BOARD_TASK, payload);
    await setReelRunId(payload.reelId, run.id);
    return true;
  } catch (e) {
    console.error("[template-reel-board] could not queue", { reelId: payload.reelId, error: e });
    await setReelStatus(payload.reelId, "failed", BOARD_NOT_STARTED).catch(() => null);
    return false;
  }
}

/** One reel per ticked idea, on the page given or a new one, each with its own task. */
export async function startReels(args: {
  orgId: string; clientId: string; userId: string; batchId: string | null; product: ClientProduct; concept: TemplateConcept; ideas: ReelIdea[];
}, deps: Deps = {}): Promise<{ batchId: string; reelIds: string[] }> {
  const trigger = deps.trigger ?? tasks.trigger;
  const batchId = args.batchId ?? crypto.randomUUID();
  const { orgId, clientId, userId, product, concept, ideas } = args;
  const reelIds = await insertReels({ orgId, clientId, userId, batchId, product, concept, ideas });
  await Promise.all(reelIds.map((reelId) => startBoard({ reelId, clientId, userId, shotIds: "all" }, trigger)));
  return { batchId, reelIds };
}

/** Draws a reel's shots again: one, the ones without a sketch, or all. Throws ReelBusyError when
 *  something is already writing or drawing it: the reel is taken in one write, before its task starts. */
export async function startDraw(args: { clientId: string; reelId: string; userId: string; shotIds: BoardPayload["shotIds"] }, deps: Deps = {}): Promise<void> {
  const trigger = deps.trigger ?? tasks.trigger;
  if (!(await claimReel(args.clientId, args.reelId, "drawing"))) throw new ReelBusyError();
  const started = await startBoard({ reelId: args.reelId, clientId: args.clientId, userId: args.userId, shotIds: args.shotIds }, trigger);
  if (!started) throw new Error(BOARD_NOT_STARTED);
}
