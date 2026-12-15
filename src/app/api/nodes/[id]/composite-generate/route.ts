import { getAiCatalog } from "@/lib/ai-models/catalog";
import { nodeModelId, INVALID_PARAMS_MESSAGE, CATALOG_LOAD_FAILED_MESSAGE } from "@/lib/ai-models/runnable";
import { imageRun } from "@/lib/image-gen/image-run";
import { getStoryboardVersionInputs, getVersionById } from "@/lib/db/versions";
import { STORYBOARD_PROMPT_ID, drawsAsSketch } from "@/lib/scripts/script-composites";
import { drawnFromId, drawnFromUrls, keptDrawnFrom } from "@/lib/scripts/make-real";
import type { EditIntent } from "@/lib/image-gen/edit-prompt";
import { apiError, withNode } from "@/lib/api/route-helpers";
import { loadCompositeInputs } from "@/lib/composite/load-inputs";
import {
  referenceImagesOf,
  resolveCompositeMentions,
  danglingMentions,
  danglingMentionMessage,
  mentionIds,
  type CompositeRef,
} from "@/lib/composite/references";
import { compositeContextLines, contextIds, resolveContextMentions } from "@/lib/composite/context";
import { resolveCompositeModelId } from "@/lib/composite/model";
import { referenceProblem, runCompositeGeneration } from "@/lib/composite/run-generation";
import { IMAGE_GEN_MASK_MIME, MASK_NOT_PNG_MESSAGE } from "@/lib/image-gen/task-payload";
import {
  buildCompositePrompt,
  buildCompositeEditBrief,
  withCompositeEditRules,
  COMPOSITE_PROMPT_ID,
  COMPOSITE_EDIT_PROMPT_ID,
} from "@/prompts/composite-generate";

const EDIT_INTENTS: readonly EditIntent[] = ["remove", "replace", "add", "modify", "freeform", "real"];

type EditBody = {
  baseVersionId?: unknown;
  intent?: unknown;
  prompt?: unknown;
  extraIds?: unknown;
  /** D626 — Make real: the pictures the sketch was drawn from that the operator kept ticked. */
  drawnFrom?: unknown;
  maskBase64?: unknown;
  maskMime?: unknown;
};

// D312 — the Composite node's generation. image-generate/route.ts is the template, not the
// route: the pipeline lives in runCompositeGeneration; the prompt comes from the node's own
// instruction and the reference roster instead of a connected Prompt node. Every operator error
// is refused BEFORE a generation row exists, so nothing is reserved for a request that could
// never run.

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return withNode(req, params, { need: "generate" }, async (nodeId, node, caller, clientId, effectiveOrgId) => {
    const body = (await req.json().catch(() => null)) as
      | { instruction?: unknown; modelId?: unknown; params?: unknown; edit?: EditBody }
      | null;

    // The body wins: the canvas autosaves on a delay, so the stored instruction can lag what the
    // operator just typed and clicked Generate on.
    const stored = (node.data as Record<string, unknown> | null)?.instruction;
    const rawInstruction =
      typeof body?.instruction === "string" ? body.instruction : typeof stored === "string" ? stored : "";
    if (!rawInstruction.trim()) return apiError("Say what to make — the instruction is empty.", 400);

    // The catalog read doesn't depend on the inputs: side by side.
    const [inputs, catalog] = await Promise.all([
      loadCompositeInputs(nodeId, clientId),
      getAiCatalog().catch((e) => {
        console.error("[composite-generate] catalog read failed", e);
        return null;
      }),
    ]);
    if (!catalog) return apiError(CATALOG_LOAD_FAILED_MESSAGE, 500);
    if (!inputs.ok) return apiError(inputs.error, 400);
    const { refs, avatarIds, contexts } = inputs;

    // D320 — a chip on a wired script or shot is not dangling, though it carries no image.
    const dangling = danglingMentions(rawInstruction, refs, contextIds(contexts));
    if (dangling.length) return apiError(danglingMentionMessage(dangling), 400);

    // D312 — the operator's model, Seedream by default. A non-Seedream composite of an avatar
    // works with Gemini Omni, Kling and Veo but not Seedance; the picker says so.
    const modelId = resolveCompositeModelId(typeof body?.modelId === "string" ? body.modelId : undefined);
    // D563 — live runs; hidden only on the node that already uses it; anything else is refused.
    const run = imageRun(catalog, modelId, { existingNodeModelId: nodeModelId(node.data) });
    if (!run.ok) return apiError(run.message, 400);
    const config = run.spec;

    const parsed = config.schema.safeParse(body?.params ?? {});
    if (!parsed.success) {
      console.error("[composite-generate] invalid params", { modelId, issues: parsed.error.issues });
      return apiError(INVALID_PARAMS_MESSAGE, 400);
    }
    const validatedParams = parsed.data as Record<string, unknown>;

    const compositeRun = { nodeId, clientId, orgId: effectiveOrgId, caller, modelId, config, params: validatedParams };

    // D312 — Edit: the composite's current picture is image 1; the ticked references and any the
    // instruction mentions follow it. Image Gen's per-intent template, plus the composite's
    // preservation rules, so an edit cannot drift the face or invent branding.
    if (body?.edit) {
      const edit = body.edit;
      // A painted region (GPT Image): only a model that takes a mask may receive one.
      const mask =
        typeof edit.maskBase64 === "string" && edit.maskBase64
          ? { base64: edit.maskBase64, mime: typeof edit.maskMime === "string" ? edit.maskMime : IMAGE_GEN_MASK_MIME }
          : undefined;
      if (mask && mask.mime !== IMAGE_GEN_MASK_MIME) return apiError(MASK_NOT_PNG_MESSAGE, 400);
      if (mask && !config.supportsMask) {
        return apiError(`${config.label} can't edit a painted region — type the change instead, or pick GPT Image.`, 400);
      }
      const base = typeof edit.baseVersionId === "string" ? await getVersionById(edit.baseVersionId) : null;
      if (!base || base.node_id !== nodeId || typeof base.output !== "string") {
        return apiError("No picture to edit — generate one first.", 400);
      }
      const intent = EDIT_INTENTS.find((i) => i === edit.intent) ?? "freeform";
      // D626 — Make real reads back the pictures the sketch was drawn from; nothing has to be wired.
      // Only those the sketch recorded are sent, whatever the request names.
      const drawn = intent === "real"
        ? keptDrawnFrom(drawnFromUrls(await getStoryboardVersionInputs(nodeId)), edit.drawnFrom)
        : [];
      if (intent === "real" && drawn.length === 0) {
        return apiError("This picture has no storyboard pictures to make it real from.", 400);
      }
      const wanted = new Set([
        ...(Array.isArray(edit.extraIds) ? edit.extraIds.filter((id): id is string => typeof id === "string") : []),
        ...mentionIds(rawInstruction),
      ]);
      const drawnRefs: CompositeRef[] = drawn.map((url, i) => ({
        nodeId: drawnFromId(i), name: "a picture this frame was drawn from", role: "image", image: { url }, position: i + 2,
      }));
      const extras: CompositeRef[] = [
        ...drawnRefs,
        ...refs.filter((r) => wanted.has(r.nodeId)).map((r, i) => ({ ...r, position: drawnRefs.length + i + 2 })),
      ];
      const images = [{ url: base.output }, ...referenceImagesOf(extras)];
      const problem = referenceProblem(images, config);
      if (problem) return apiError(problem.message, problem.status);

      const handEdited = typeof edit.prompt === "string" ? edit.prompt.trim() : "";
      // The operator sees and may edit the brief; the rules are always appended here, out of sight.
      const brief =
        handEdited ||
        buildCompositeEditBrief({
          instruction: resolveCompositeMentions(rawInstruction, extras),
          intent,
          extras,
          masked: Boolean(mask),
        });
      // A sketch drawn from an avatar keeps that person exactly; the drawn pictures may hold one.
      const prompt = withCompositeEditRules(brief, refs.some((r) => r.role === "avatar") || drawn.length > 0);
      const referenceUrls = images.map((i) => i.url);
      return runCompositeGeneration({
        ...compositeRun,
        prompt,
        referenceUrls,
        mask,
        inputsUsed: {
          promptId: COMPOSITE_EDIT_PROMPT_ID,
          mode: "edit",
          masked: Boolean(mask),
          baseVersionId: base.id,
          baseImageUrl: base.output,
          intent,
          instruction: rawInstruction,
          prompt,
          referenceImageUrls: referenceUrls,
          avatarIds,
        },
      });
    }

    // D454 — a storyboard Composite whose instruction still opens with the panel's drawing style
    // is redrawn as the script page draws a panel: the pictures it was drawn from first (so the
    // prompt's "Reference image N" still points at them), then anything wired, and the prompt as
    // written, without the composite's photo rules.
    const recipe = typeof (node.data as Record<string, unknown> | null)?.storyboardPanel === "string"
      ? await getStoryboardVersionInputs(nodeId)
      : null;
    const recipeUrls = Array.isArray(recipe?.referenceImageUrls)
      ? recipe.referenceImageUrls.filter((u): u is string => typeof u === "string")
      : [];
    if (recipe && typeof recipe.prompt === "string" && drawsAsSketch(rawInstruction, recipe.prompt)) {
      const extras: CompositeRef[] = refs.map((r, i) => ({ ...r, position: recipeUrls.length + i + 1 }));
      const images = [...recipeUrls.map((url) => ({ url })), ...referenceImagesOf(extras)];
      const problem = referenceProblem(images, config);
      if (problem) return apiError(problem.message, problem.status);
      const prompt = resolveCompositeMentions(rawInstruction, extras);
      const referenceUrls = images.map((i) => i.url);
      return runCompositeGeneration({
        ...compositeRun,
        prompt,
        referenceUrls,
        inputsUsed: {
          promptId: STORYBOARD_PROMPT_ID,
          mode: "storyboard",
          instruction: rawInstruction,
          prompt,
          referenceImageUrls: referenceUrls,
          avatarIds,
        },
      });
    }

    const images = referenceImagesOf(refs);
    const problem = referenceProblem(images, config);
    if (problem) return apiError(problem.message, problem.status);

    const referenceUrls = images.map((i) => i.url);
    const prompt = buildCompositePrompt({
      refs,
      instruction: resolveCompositeMentions(resolveContextMentions(rawInstruction, contexts), refs),
      context: compositeContextLines(contexts, rawInstruction),
    });

    return runCompositeGeneration({
      ...compositeRun,
      prompt,
      referenceUrls,
      inputsUsed: {
        promptId: COMPOSITE_PROMPT_ID,
        instruction: rawInstruction,
        prompt,
        referenceImageUrls: referenceUrls,
        avatarIds,
        contextNodeIds: contexts.map((c) => c.nodeId),
      },
    });
  });
}
