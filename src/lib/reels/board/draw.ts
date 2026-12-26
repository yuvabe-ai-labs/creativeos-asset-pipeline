import "server-only";
import { ModelRefusedError } from "@/lib/ai-models/runnable";
import { CreditLimitError } from "@/lib/db/credit-transactions";
import { setSketch } from "@/lib/db/reels";
import { runBilledImageGeneration } from "@/lib/image-gen/billed-run";
import { plainImageFailure } from "@/lib/image-gen/failure-copy";
import { PANEL_MODEL_ID } from "@/lib/scripts/visualise/constants";
import { HOUSE_STYLE_REF } from "@/lib/scripts/visualise/house-style";
import { uploadReelSketch } from "@/lib/storage";
import { extForContentType } from "@/lib/storage/paths";
import { REEL_SKETCH_ASPECT } from "../constants";
import type { Reel, ReelShot } from "../schema";
import { buildSketchPrompt } from "./sketch-prompt";

// One rough sketch (D700), owned by its reel and billed like any image: the billed run reserves,
// draws, stores and settles, and refunds when anything fails. The model is fixed (the storyboard's).

type Deps = { run?: typeof runBilledImageGeneration };

/** Draws one shot and writes how it ended on the shot. `cap` is the model's room for pictures
 *  beside the style image: the reel's person takes one place, the product's pictures the rest. Throws only when credits ran out, so the board stops; any other failure stays on the shot. */
export async function drawSketch(
  args: { reel: Reel; shot: ReelShot; orgId: string; userId: string | null; pictures: string[]; cap: number },
  deps: Deps = {},
): Promise<void> {
  const run = deps.run ?? runBilledImageGeneration;
  const { reel, shot, orgId, userId } = args;
  // Only a reel with a person on screen is drawn from its person's picture (D715).
  const person = reel.onScreen === "person" && args.cap > 0 ? reel.person?.url ?? null : null;
  const pictures = args.pictures.slice(0, Math.max(0, args.cap - (person ? 1 : 0)));
  const prompt = buildSketchPrompt({ reel, shot, pictureCount: pictures.length, hasPerson: person !== null });
  // In the prompt's order: the product, then the person, the house style image last.
  const sent = [...pictures, ...(person ? [person] : [])];
  await setSketch(shot.id, { status: "drawing" });
  try {
    const { generation } = await run({
      owner: { reelId: reel.id }, orgId, clientId: reel.clientId, userId, userEmail: null,
      modelId: PANEL_MODEL_ID, aspect: REEL_SKETCH_ASPECT, prompt,
      referenceUrls: [...sent, HOUSE_STYLE_REF.dataUrl],
      inputsSnapshot: { slot: "reel-sketch", shotId: shot.id, prompt, referenceUrls: [...sent, HOUSE_STYLE_REF.id] },
      store: (body, mimeType) =>
        uploadReelSketch({ clientId: reel.clientId, reelId: reel.id, shotId: shot.id, ext: extForContentType(mimeType), body, contentType: mimeType }),
    });
    await setSketch(shot.id, { status: "ready", url: generation.output_snapshot, generationId: generation.id });
  } catch (e) {
    // Nothing was charged: the billed run refunded the reservation (D291).
    const capped = e instanceof CreditLimitError;
    const said = capped || e instanceof ModelRefusedError;
    if (!said) console.error("[template-reel-board] a sketch failed", { reelId: reel.id, shotId: shot.id, error: e });
    await setSketch(shot.id, { status: "failed", error: said ? (e as Error).message : plainImageFailure(e instanceof Error ? e.message : "") });
    if (capped) throw e;
  }
}
