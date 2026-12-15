import { z } from "zod";
import { apiError, apiOk, withClient, withTryCatch } from "@/lib/api/route-helpers";
import { getScript } from "@/lib/db/scripts";
import { failPanelTake, insertPanelTake, setPanelPick, succeedPanelTake } from "@/lib/db/script-panels";
import { CreditLimitError } from "@/lib/db/credit-transactions";
import { loadVisualiseBoard } from "@/lib/scripts/visualise/board-server";
import { isVisualiseStage } from "@/lib/scripts/visualise/cast";
import { panelAssets, panelInputs, panelReferenceCap } from "@/lib/scripts/visualise/panel-inputs";
import { panelAspect, panelChangePrompt, panelStyle, promptStyle, type PanelReference } from "@/lib/scripts/visualise/panel-prompt";
import { promptForDraw, waitingMessage } from "@/lib/scripts/visualise/state";
import { runPanelGeneration } from "@/lib/scripts/visualise/run-panel";
import { isPanelModel, PANEL_MODEL_ID } from "@/lib/scripts/visualise/constants";
import { getAiCatalog } from "@/lib/ai-models/catalog";
import { imageModelsFrom } from "@/lib/ai-models/model-lists";
import { MODEL_UNAVAILABLE_MESSAGE, ModelRefusedError } from "@/lib/ai-models/runnable";
import { imageRun } from "@/lib/image-gen/image-run";

// One Nano Banana 2 image with up to 14 references.
export const maxDuration = 300;

type Ctx = { params: Promise<{ id: string; scriptId: string; shotId: string }> };

const KindSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("draw") }),
  z.object({ kind: z.literal("edited"), prompt: z.string() }),
  z.object({ kind: z.literal("reset") }),
  // D449 — Redraw: change the picked take by one note, or draw fresh with the note added.
  z.object({ kind: z.literal("change"), note: z.string().trim().min(1).max(500) }),
  z.object({ kind: z.literal("fresh"), note: z.string().trim().max(500) }),
]);
// The model chosen under Advanced, if any; the route checks it against the catalog's panel models.
const DrawSchema = KindSchema.and(z.object({ modelId: z.string().optional() }));

// POST /api/clients/:id/scripts/:scriptId/panels/:shotId — D342–D346: draw one shot's panel.
// The take is stored "running" with what it is drawn from (prompt, shot fingerprint, faces)
// BEFORE the model is called, so an avatar refined mid-draw shows the result out of date at
// once. A drawn take becomes the pick; the operator can pick an earlier one back.
export async function POST(req: Request, { params }: Ctx) {
  const { scriptId, shotId } = await params;
  return withClient(req, params, { need: "generate" }, async (clientId, client, caller) =>
    withTryCatch("Could not draw the panel.", async () => {
      const body = DrawSchema.safeParse(await req.json().catch(() => null));
      if (!body.success) return apiError("Invalid request body.", 400);

      // One catalog read per request, in parallel with the script. A panel keeps no model of its
      // own, so a hidden model is refused too; nothing is reserved or stored before this.
      const [script, catalog] = await Promise.all([getScript(clientId, scriptId), getAiCatalog()]);
      const images = imageModelsFrom(catalog);
      if (body.data.modelId !== undefined && !isPanelModel(images, body.data.modelId, null)) {
        return apiError(MODEL_UNAVAILABLE_MESSAGE, 400);
      }
      if (!script) return apiError("Script not found.", 404);
      if (!isVisualiseStage(script.stage)) {
        return apiError("Panels can be drawn only while the script is in Visualise or In review.", 409);
      }
      const shot = script.doc.shots.find((s) => s.id === shotId);
      if (!shot) return apiError("No such shot in this script.", 404);

      const board = await loadVisualiseBoard(clientId, script);
      const changing = body.data.kind === "change" ? body.data.note : null;
      // D469 — a change sends the picked take first, so the shot's own references get one less slot.
      const cap = panelReferenceCap(images, body.data.modelId) - (changing !== null ? 1 : 0);
      const inputs = panelInputs({
        doc: script.doc, shot, avatars: new Map(board.avatars.map((a) => [a.id, a])),
        kits: board.kits, cap: Math.max(0, cap),
      });
      if (inputs.waitingFor.length > 0) return apiError(waitingMessage(inputs.waitingFor), 409);

      const pickId = board.picks[shot.id];
      const current = board.takes.find((t) => t.id === pickId) ?? null;
      // D449 — a change edits the picked take: its picture comes first, and only the note is new.
      // D469 — the shot's people, place and products follow it, as in a draw. Without a drawn take
      // there is nothing to change.
      if (changing !== null && !current?.url) return apiError("There is no panel to change yet. Draw one first.", 409);
      const references: PanelReference[] = changing !== null
        ? [{ url: current!.url!, panel: true }, ...inputs.references]
        : inputs.references;
      const chosen = changing !== null
        ? {
            ok: true as const,
            prompt: panelChangePrompt(changing, { shot, people: inputs.people, references, assets: panelAssets(script.doc, shot), style: panelStyle(script.doc) }),
            edited: false,
          }
        : promptForDraw(body.data, current, inputs);
      if (!chosen.ok) return apiError(chosen.error, 400);
      const referenceUrls = references.map((r) => r.url);

      // D563 — refuse a model the catalog won't run before the take is stored (a panel has no
      // node, so hidden is refused too). The billed run checks again; this keeps no failed take.
      const run = imageRun(catalog, body.data.modelId ?? PANEL_MODEL_ID);
      if (!run.ok) return apiError(run.message, 400);
      const take = await insertPanelTake({
        clientId, scriptId: script.id, shotId: shot.id, prompt: chosen.prompt, promptEdited: chosen.edited,
        shotKey: inputs.shotKey, faces: inputs.faces, userId: caller.userId,
      });
      let pickMoved = false;
      try {
        const { generation } = await runPanelGeneration({
          clientId, scriptId: script.id, shotId: shot.id, orgId: client.org_id,
          userId: caller.userId, userEmail: caller.email ?? null,
          aspect: panelAspect(script.doc), prompt: chosen.prompt, modelId: body.data.modelId,
          referenceUrls,
          // D630 — the style the prompt was written in: an edited or kept prompt keeps its own.
          style: promptStyle(chosen.prompt, panelStyle(script.doc)),
        });
        const meta = (generation.meta ?? {}) as { width?: number | null; height?: number | null };
        // YUV-422 — the pick moves first, while the take still reads as running: a board read
        // between these two writes sees a panel still drawing. The other order showed the
        // finished take with the old pick, so the old frame flashed back.
        await setPanelPick(script.id, shot.id, take.id);
        pickMoved = true;
        const done = await succeedPanelTake(take.id, {
          url: generation.output_snapshot ?? "", width: meta.width ?? null, height: meta.height ?? null,
          generationId: generation.id,
        });
        return apiOk({ take: done, pickId: done.id });
      } catch (e) {
        // Never leave the pick on a take that did not land.
        if (pickMoved && current) await setPanelPick(script.id, shot.id, current.id).catch(() => null);
        // Nothing was charged: the billed run refunded the reservation (D291).
        const capped = e instanceof CreditLimitError;
        const message = e instanceof Error ? e.message : "The panel could not be drawn.";
        await failPanelTake(take.id, message).catch(() => null);
        return apiError(message, capped ? 402 : e instanceof ModelRefusedError ? 400 : 502);
      }
    }),
  );
}
