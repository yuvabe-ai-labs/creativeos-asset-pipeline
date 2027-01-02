import "server-only";
import { tasks } from "@trigger.dev/sdk";
import { claimReel, insertReels, setReelRunId, setReelStatus } from "@/lib/db/reels";
import type { ClientProduct } from "@/lib/products/schema";
import type { TemplateConcept } from "@/lib/templates/schema";
import { BOARD_NOT_STARTED, REEL_BOARD_TASK, REEL_BUSY } from "../constants";
import type { ReelIdea } from "../schema";
import type { BoardPayload } from "./run";

// Starting boards (D701). Each reel gets its own background task, so one failing never holds up
// another. The cost check comes before this, in the route: nothing here decides about credits.

type Deps = { trigger?: typeof tasks.trigger };

/** How long a queued run may wait to begin: a little under REEL_STUCK_MS (15 minutes). */
const RUN_TTL = "14m";

/** Something is already writing or drawing this reel. */
export class ReelBusyError extends Error {
  constructor() {
    super(REEL_BUSY);
    this.name = "ReelBusyError";
  }
}

/** Starts one reel's task. A task that can't be started leaves the reel needing a fix; false then. */
async function startBoard(payload: BoardPayload, trigger: NonNullable<Deps["trigger"]>): Promise<boolean> {
  let runId: string;
  try {
    // A run that has not begun by the time its reel reads as stopped is never begun (RUN_TTL):
    // Try again then starts the only run there is.
    runId = (await trigger(REEL_BOARD_TASK, payload, { ttl: RUN_TTL })).id;
  } catch (e) {
    console.error("[template-reel-board] could not queue", { reelId: payload.reelId, error: e });
    await setReelStatus(payload.reelId, "failed", BOARD_NOT_STARTED).catch(() => null);
    return false;
  }
  // The run is queued whether or not its id could be noted: the reel is not failed for that.
  await setReelRunId(payload.reelId, runId).catch((e) => console.error("[template-reel-board] could not note the run", { reelId: payload.reelId, error: e }));
  return true;
}

/** One reel per ticked idea, on the page given or a new one, each with its own task. */
export async function startReels(args: {
  orgId: string; clientId: string; userId: string; batchId: string | null; product: ClientProduct; concept: TemplateConcept; ideas: ReelIdea[];
}, deps: Deps = {}): Promise<{ batchId: string; reelIds: string[] }> {
  const trigger = deps.trigger ?? tasks.trigger;
  const batchId = args.batchId ?? crypto.randomUUID();
  const { orgId, clientId, userId, product, concept, ideas } = args;
  const made = await insertReels({ orgId, clientId, userId, batchId, product, concept, ideas });
  await Promise.all(made.map(({ id, token }) => startBoard({ reelId: id, clientId, userId, shotIds: "all", token }, trigger)));
  return { batchId, reelIds: made.map((r) => r.id) };
}

/** Draws a reel's shots again: one, the ones without a sketch, or all. Throws ReelBusyError when
 *  something is already writing or drawing it: the reel is taken in one write, before its task starts. */
export async function startDraw(args: { clientId: string; reelId: string; userId: string; shotIds: BoardPayload["shotIds"]; noted?: BoardPayload["noted"] }, deps: Deps = {}): Promise<void> {
  const trigger = deps.trigger ?? tasks.trigger;
  const token = await claimReel(args.clientId, args.reelId, "drawing");
  if (!token) throw new ReelBusyError();
  const started = await startBoard({ reelId: args.reelId, clientId: args.clientId, userId: args.userId, shotIds: args.shotIds, token, ...(args.noted ? { noted: args.noted } : {}) }, trigger);
  if (!started) throw new Error(BOARD_NOT_STARTED);
}
