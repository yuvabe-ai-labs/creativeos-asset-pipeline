import "server-only";
import { getAiCatalog } from "@/lib/ai-models/catalog";
import { imageModelsFrom } from "@/lib/ai-models/model-lists";
import { CreditLimitError } from "@/lib/db/credit-transactions";
import { getClientProduct } from "@/lib/db/products";
import { getReelForRun, saveScript, setReelStatus, takeReel } from "@/lib/db/reels";
import { getTemplateCategoryOnly } from "@/lib/db/templates";
import { detailsForFields } from "@/lib/products/answers";
import { GENERATE_ALL_CONCURRENCY } from "@/lib/scripts/visualise/constants";
import { panelReferenceCap } from "@/lib/scripts/visualise/panel-inputs";
import { runQueue } from "@/lib/scripts/visualise/queue";
import type { ScriptInput } from "@/prompts/reel-script";
import { REEL_STOPPED, SCRIPT_FAILED, SKETCHES_FAILED } from "../constants";
import type { Reel, ReelShot, ShotTextKey } from "../schema";
import { makeReelPerson } from "../clip/avatar";
import { drawSketch } from "./draw";
import { writeScript } from "./script";

// One reel's board, run by the template-reel-board task (D701): its script when it has none yet,
// then its sketches, three at a time. Each sketch is charged on its own (D700); when credits run
// out no further shot is started. A reel can't be removed while this runs, so it never checks.

/** `token` is the reel's start this run was queued for: a run whose reel has been started again since does nothing. */
export type BoardPayload = { reelId: string; clientId: string; userId: string | null; shotIds: string[] | "missing" | "all"; token: string;
  /** A redraw from a note (D750): the shot, and the words the note changed. Its sketch is then drawn after the one it replaces. */
  noted?: { shotId: string; changed: ShotTextKey[] } };

type Deps = { write?: typeof writeScript; draw?: typeof drawSketch; person?: typeof makeReelPerson };

/** What the script is written from: the product's details, what a reel may say about it and the
 *  category's rules. Never the brand KB (D681). Null when the product or its category is gone. */
export async function scriptInput(reel: Reel): Promise<ScriptInput | null> {
  const product = await getClientProduct(reel.clientId, reel.productId);
  const category = product ? await getTemplateCategoryOnly(product.categoryId) : null;
  if (!product || !category) return null;
  const { fixed, variable } = detailsForFields(product.details, category.fields);
  return {
    reel, rules: category.rules, maySay: product.details.maySay.values.map((v) => v.value),
    details: [
      ...fixed.filter((f) => f.answer.value.trim()).map((f) => ({ name: f.field.name, value: f.answer.value })),
      ...variable.filter((v) => v.answer.values.length).map((v) => ({ name: v.field.name, value: v.answer.values.map((a) => a.value).join("; ") })),
    ],
  };
}

function chosen(shots: ReelShot[], which: BoardPayload["shotIds"]): ReelShot[] {
  if (which === "all") return shots;
  if (which === "missing") return shots.filter((s) => s.sketch.status !== "ready");
  return shots.filter((s) => which.includes(s.id));
}

export async function runReelBoard(payload: BoardPayload, deps: Deps = {}): Promise<void> {
  const { write = writeScript, draw = drawSketch, person = makeReelPerson } = deps;
  // Before anything is written, drawn or charged: only the run of the reel's latest start goes on.
  if (!(await takeReel(payload.reelId, payload.token))) return;
  const found = await getReelForRun(payload.reelId);
  if (!found) return;
  const { orgId, pictures } = found;
  let reel = found.reel;
  const userId = payload.userId ?? found.createdBy;
  try {
    if (reel.shots.some((s) => s.text.seconds === 0)) {
      await setReelStatus(reel.id, "writing");
      try {
        const input = await scriptInput(reel);
        if (!input) throw new Error("The reel's product or its category is gone.");
        await saveScript(reel.id, await write(reel, input, { recordFor: { orgId, clientId: reel.clientId, userId } }));
      } catch (e) {
        console.error("[template-reel-board] the script failed", { reelId: reel.id, error: e });
        await setReelStatus(reel.id, "failed", SCRIPT_FAILED);
        return;
      }
      // The shots as they are now: a sketch is drawn from the words that were just saved.
      reel = (await getReelForRun(reel.id))?.reel ?? reel;

      // The reel's person, once, before its first board (D715): every sketch is then drawn from that
      // picture, and the clip is made with it. Only here, in the run that wrote the script: a later
      // redraw never makes, and charges for, one nobody asked for. If it can't be made the board is
      // still drawn, as it was before there was one; Create avatar on the board makes it later.
      if (reel.onScreen === "person" && !reel.person) {
        try {
          reel = { ...reel, person: await person({ reel, orgId, userId, userEmail: null }) };
        } catch (e) {
          console.error("[template-reel-board] the reel's person could not be made; drawing without", { reelId: reel.id, error: e instanceof Error ? e.message : e });
        }
      }
    }

    await setReelStatus(reel.id, "drawing");
    const cap = panelReferenceCap(imageModelsFrom(await getAiCatalog()));
    let refused: string | null = null;
    await runQueue(chosen(reel.shots, payload.shotIds), GENERATE_ALL_CONCURRENCY, async (shot) => {
      try {
        // The sketch a note redraws is still on the shot here: it is replaced only when the new one is ready.
        const noted = payload.noted?.shotId === shot.id && shot.sketch.status === "ready" && shot.sketch.url ? payload.noted : null;
        await draw({ reel, shot, orgId, userId, pictures, cap, ...(noted && shot.sketch.url ? { earlier: { url: shot.sketch.url, changed: noted.changed } } : {}) });
      } catch (e) {
        // drawSketch throws only when credits ran out: nothing further is started.
        refused = e instanceof CreditLimitError ? e.message : refused ?? SKETCHES_FAILED;
      }
    }, () => refused !== null);

    const after = (await getReelForRun(reel.id))?.reel;
    if (!after) return;
    if (after.shots.every((s) => s.sketch.status === "ready")) await setReelStatus(reel.id, "ready");
    else await setReelStatus(reel.id, "failed", refused ?? SKETCHES_FAILED);
  } catch (e) {
    console.error("[template-reel-board] the board stopped", { reelId: reel.id, error: e });
    await setReelStatus(reel.id, "failed", REEL_STOPPED).catch(() => null);
  }
}
