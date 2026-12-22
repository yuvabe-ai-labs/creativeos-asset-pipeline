import { z } from "zod";
import { editorLockResponse } from "@/lib/editor/lock-guard";
import { tasks } from "@trigger.dev/sdk/v3";
import { getUpstreamOutputs } from "@/lib/db/nodes";
import { insertGeneration, failGeneration } from "@/lib/db/generations";
import { isVideoAudioEnabled, asResolutionString } from "@/lib/video-gen/cost";
import { NO_PRICE_MESSAGE } from "@/lib/ai-models/run-price";
import { currentPrice } from "@/lib/ai-models/pricing";
import { videoEstimateUsd } from "@/lib/ai-models/video-price";
import { creditsFromUsd, creditSettingsAt } from "@/lib/credits/units";
import { reserveCredits, refundReservation, CreditLimitError } from "@/lib/db/credit-transactions";
import { getAiCatalog } from "@/lib/ai-models/catalog";
import { nodeModelId, NO_ESTIMATE_MESSAGE } from "@/lib/ai-models/runnable";
import { videoRun } from "@/lib/video-gen/video-run";
import { videoModelsFrom } from "@/lib/ai-models/model-lists";
import { areFramesAndRefsExclusive, validateAgainstRules } from "@/lib/video-gen/constraints";
import {
  assignImageRoles,
  autoAssignImageRoles,
  orderImagesForPromptTokens,
  type UpstreamImageRef,
} from "@/lib/video-gen/assign-image-roles";
import {
  citedIdsOfResolved,
  refRoleLabels,
  renderResolvedPrompt,
  resolveVideoGenPrompt,
  roleDialectOfResolved,
} from "@/lib/video-gen/resolve-prompt";
import { withFoodNegative } from "@/lib/video-gen/food-negative";
import { referenceRolesLine } from "@/lib/nodes/ref-roles";
import { withRequestLines } from "@/lib/video-gen/request-prompt";
import { NO_ON_SCREEN_TEXT_LINE, soundDesignClause } from "@/lib/video-gen/compose-omni-prompt";
import { multishotCapabilityFor, multishotModelsSharingPlan, checkLadder } from "@/lib/nodes/multishot-models";
import { checkPlanLimits, planCoverage, type MultishotPlan } from "@/lib/nodes/multishot-plan";
import { totalOf } from "@/lib/nodes/multishot-cuts";
import { mapUpstreamForVideo } from "@/lib/nodes/resolve-inputs";
import { getPromptUpstream, presenterVoiceForSeedance, speakerVoicesForSeedance, withAvatarImages } from "@/lib/avatars/presenter-server";
import { isSilentShotPrompt, SILENT_SHOT_AVOID } from "@/lib/dialogue/render";
import { avoidClause } from "@/lib/video-gen/providers/avoid-clause";
import { scriptAssetIds, withScriptAssetImages } from "@/lib/scripts/asset-nodes";
import { referenceCapFor, selectReferences, unusableReferences } from "@/lib/video-gen/select-references";
import {
  missingRefsMessage,
  refEntriesOf,
  singleTakeTargetFor,
} from "@/lib/nodes/ref-binding";
import { apiError, apiOk, withNode } from "@/lib/api/route-helpers";
import { isGeneratedImageType } from "@/lib/nodes/image-node-types";
import { creditLimitError } from "@/lib/billing/credit-limit-error";

const ImageRoleSchema = z.enum(["start_frame", "end_frame", "reference", "off"]);

const GenerateBodySchema = z.object({
  modelId: z.string().optional(),
  params: z.record(z.string(), z.unknown()).optional(),
  imageRoles: z.record(z.string(), ImageRoleSchema).optional(),
  mock: z.boolean().optional(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withNode(req, params, { need: "generate" }, async (nodeId, node, caller, clientId, effectiveOrgId) => {
    const raw = await req.json().catch(() => null);
    const parsed = GenerateBodySchema.safeParse(raw);
    if (!parsed.success) {
      return apiError(`Invalid request body: ${parsed.error.issues.map((i) => i.message).join(", ")}`, 400);
    }
    const body = parsed.data;

    // D390 — a clip in the Editor's reel can't regenerate. The catalog read doesn't depend on it.
    const [locked, catalog] = await Promise.all([editorLockResponse(nodeId), getAiCatalog()]);
    if (locked) return locked;

    const modelId = body.modelId ?? videoModelsFrom(catalog).defaultId;
    // D563 — live runs; hidden only on the node that already uses it; anything else is refused.
    // The spec (params, rules, image inputs, label, provider) is the catalog row's.
    const run = videoRun(catalog, modelId, { existingNodeModelId: nodeModelId(node.data) });
    if (!run.ok) return apiError(run.message, 400);
    const config = run.spec;

    // Build params using model's param specs (defaults where not provided)
    const bodyParams = body.params ?? {};
    const resolvedParams = Object.fromEntries(
      config.params.map((spec) => [
        spec.name,
        bodyParams[spec.name] ?? spec.defaultValue,
      ]),
    );

    const mockMode = body.mock === true;

    // Image role assignments sent from focus view
    const imageRoles = body.imageRoles ?? {};

    // Resolve upstream nodes — same 2-level traversal as upstream-images route
    // D436 — an Avatar wired straight in is its images.
    // D450 — a Product or Location node wired straight here is its pictures, like an avatar.
    const upstream = withScriptAssetImages(await withAvatarImages(nodeId, await getUpstreamOutputs(nodeId)));

    // Two prompt-node lanes can feed this node (see resolve-prompt.ts): a video-prompt node's
    // STRING output, or a multishot-prompt node's MultishotPlan OBJECT rendered against its
    // upstream Multishot node's cuts. Never falls through to a stringified object.
    // D299 — the prompt node's upstream includes the presenter's virtual input when it is in the
    // shot, so its face resolves, takes an image role and is sent like any connected image.
    const resolved = await resolveVideoGenPrompt(
      upstream,
      getPromptUpstream,
      singleTakeTargetFor(config),
      clientId,
    );
    if (!resolved.ok) return apiError(resolved.reason, 400);
    // BUG-010 — a citation whose image is gone would ship as plain text where a token belongs.
    // Refused here, before any generation row or credit reservation, like the guards below.
    if (resolved.missingRefs.length > 0) {
      return apiError(missingRefsMessage(resolved.missingRefs), 400);
    }
    let { prompt } = resolved;
    const promptNode = resolved.promptNode;

    // D236 — the multishot lane generates on the model the PLAN was written for. A request naming
    // any other model is a payload built from the wrong contract: the beats carry the first
    // model's reference tokens and the ladder was built against its window. The client coerces;
    // a route that trusts the client is not enforcing anything, which is the mistake D232's own
    // comment records having shipped once.
    //
    // Placed here — before the image-role resolution below, and well before insertGeneration and
    // reserveCredits — for the same reason as the D97 rules check further down: a rejected request
    // must neither record a generation nor touch the org's credit balance.
    if (resolved.cuts) {
      // D486 — any model that reads the plan as written is accepted (Omni 1.1 and 1.2 share one);
      // its length and limits are then checked against the model actually requested.
      if (!multishotModelsSharingPlan(resolved.targetModel).includes(modelId)) {
        return apiError(
          `This multishot plan was written for ${multishotCapabilityFor(resolved.targetModel).label}. Regenerate the prompt to target another model.`,
          400,
        );
      }
      const cap = multishotCapabilityFor(modelId);

      const ladder = checkLadder(resolved.cuts, cap);
      if (!ladder.ok) return apiError(ladder.reason, 400);

      const limits = checkPlanLimits(
        promptNode.activeOutput as MultishotPlan,
        resolved.cuts,
        cap,
        // Measured on the rendered tokens, the same order resolve-prompt rendered against.
        refEntriesOf(resolved.promptUpstream.map((u) => mapUpstreamForVideo(u))).map((r) => r.id),
        resolved.sequenceVoiceover,
      );
      if (!limits.ok) return apiError(limits.reason, 400);

      // D279 — EVERY CUT MUST HAVE A WRITTEN BEAT.
      //
      // `renderPlan` and `checkPlanLimits` both resolve a missing beat with
      // `byId.get(cut.id) ?? ""`, so a cut the plan does not cover renders as a shot with EMPTY
      // TEXT, passes the character budgets above, and is billed. Neither guard above catches it:
      // `checkLadder` measures seconds and counts, `checkPlanLimits` measures characters, and an
      // empty string is a legal length for both.
      //
      // Sits here with them — above insertGeneration and reserveCredits — for the reason those
      // guards sit here: a rejected request must neither record a generation nor touch the org's
      // credit balance.
      //
      // Orphaned beats are deliberately NOT an error: `renderPlan` walks the cuts, so a beat whose
      // cut was removed is never rendered. Re-running `parsePlan` here instead would reject the
      // plan whole over one, which would refuse a plan that renders perfectly well.
      const coverage = planCoverage(promptNode.activeOutput as MultishotPlan, resolved.cuts);
      if (coverage.unwritten.length > 0) {
        // The FIRST one only, matching checkLadder's own rule: an operator fixes one thing at a
        // time, and a stacked list reads as a failure rather than an instruction.
        const at = resolved.cuts.findIndex((c) => c.id === coverage.unwritten[0]);
        return apiError(
          `Shot ${at + 1} has no written prompt. Re-generate the Multishot Prompt, or write that shot.`,
          400,
        );
      }

      // THE DURATION IS THE LADDER'S, NOT THE NODE'S PARAM.
      //
      // `multishot-cuts.ts`'s header has always claimed the request's duration "is derived from
      // totalOf(cuts)" and that "no generation-time balance check is needed" — but nothing tied
      // the two together, and this route read the node's own `duration` param. On Omni that meant
      // a ladder longer than the duration came back TRUNCATED at full price, which is the exact
      // failure the header says is impossible. On Kling the shot triples must sum to
      // settings.duration exactly or the request is rejected outright.
      //
      // Setting it here is what finally makes the claim true, for both models, at the one place
      // the request is actually built.
      resolvedParams.duration = totalOf(resolved.cuts);

      // multi_shot is a Kling-only param — the Omni catalog rows declare no such field, so setting
      // it unconditionally would put a field on a request whose model has no such param. Guarded on
      // the model actually declaring it (config.params), not hardcoded to a provider check, so the
      // guard tracks the param table rather than a duplicate list of which models it applies to.
      if (config.params.some((spec) => spec.name === "multi_shot")) {
        resolvedParams.multi_shot = true;
      }
    }

    // Also collect images upstream of the prompt node so that
    // image → prompt-node → video-gen connections resolve correctly.
    const promptUpstream = resolved.promptUpstream;
    const seenIds = new Set(upstream.map((u) => u.nodeId));
    const allUpstream = [
      ...upstream,
      ...promptUpstream.filter((u) => !seenIds.has(u.nodeId)),
    ];

    // D440 — a generated image (Image Gen, Composite) is sent when wired straight in or into the
    // prompt node, on either lane. It used to go only through a Multishot Prompt; one on a Motion
    // Prompt was the writer's vision context and never reached the video model. Mirrors
    // api/nodes/[id]/upstream-images.
    const directIds = new Set(upstream.map((u) => u.nodeId));
    const promptUpstreamIds = new Set(promptUpstream.map((u) => u.nodeId));

    // The upstream images this node could send, in traversal order. Mirrors the filter in
    // api/nodes/[id]/upstream-images — the focus view and the request must be looking at the
    // same set for the roles keyed by node id to mean the same thing on both sides.
    const upstreamImages: UpstreamImageRef[] = [];
    for (const node of allUpstream) {
      let url: string | undefined;
      if (node.type === "file" || node.type === "draw") {
        const data = node.data as Record<string, unknown>;
        if (data.fileKind !== "image") continue;
        url = typeof data.fileUrl === "string" ? data.fileUrl : undefined;
      } else if (
        isGeneratedImageType(node.type) &&
        (directIds.has(node.nodeId) || promptUpstreamIds.has(node.nodeId))
      ) {
        url = typeof node.activeOutput === "string" ? node.activeOutput : undefined;
      }
      if (!url) continue;
      upstreamImages.push({ nodeId: node.nodeId, url, type: node.type });
    }

    // Reference ORDER is the prompt's contract: `<IMAGE_REF_N>` was numbered at the prompt node
    // (video-prompt OR multishot-prompt — same reasoning applies to both lanes), over ITS upstream
    // in ITS order. The traversal above leads with this node's own direct upstream, so an image
    // attached straight here would take slot 0 and shift every token in the prompt onto the wrong
    // picture — silently, in a paid clip.
    const orderedImages = orderImagesForPromptTokens(
      upstreamImages,
      promptUpstream.map((u) => u.nodeId),
    );

    // An attached image IS an input. D308 — on a model that takes references, an unassigned image
    // is placed by selectReferences below (by priority, within the cap), the same rule the focus
    // view shows; the default fill still decides frames on a model that takes no references.
    const maxRefs = config.imageInputs.maxReferenceImages;
    const effectiveRoles = maxRefs > 0
      ? imageRoles
      : autoAssignImageRoles(orderedImages, imageRoles, {
          supportsStartFrame: config.imageInputs.startFrame,
          supportsReferences: false,
        });
    const assigned = assignImageRoles(orderedImages, effectiveRoles);
    const { startFrameUrl } = assigned;
    let { endFrameUrl } = assigned;

    // D308 — exactly which references go, chosen in the open: the operator's references first,
    // then the avatar's front, cited images, the avatar's sheet and the rest, within the model's
    // cap. Never a silent cut: references selected beyond the cap are refused (D97).
    const modelLabel = config.label;
    const singleTake = singleTakeTargetFor(config);
    const avatarFrontId = promptUpstream.find((u) => u.data.presenter === true)?.nodeId ?? null;
    const avatarSheet = promptUpstream.find((u) => u.data.presenter === "sheet")?.nodeId ?? null;
    const assetIds = scriptAssetIds(allUpstream);
    const roleLabels = refRoleLabels(resolved, allUpstream);
    // D428 — on Omni each frame takes one of the reference slots.
    const refCap = referenceCapFor(config.imageInputs, {
      hasStartFrame: Boolean(startFrameUrl),
      hasEndFrame: Boolean(endFrameUrl),
    });
    const selection = selectReferences({
      images: orderedImages.map((img) => ({ id: img.nodeId })),
      roles: effectiveRoles,
      cap: refCap,
      modelLabel,
      citedIds: citedIdsOfResolved(resolved, singleTake),
      avatarFrontId,
      avatarSheetId: avatarSheet,
      // D450 — a script's packshots and plates right after cited images; other angles after the sheet.
      assetMainIds: new Set(assetIds.main),
      assetAngleIds: new Set(assetIds.angles),
      storyboardIds: new Set(assetIds.storyboard),
      framesExcludeReferences: areFramesAndRefsExclusive(config.rules),
      // D633 — only Seedance's profile sheets are held back; a storyboard panel is sent like any picture.
      unusable: unusableReferences(orderedImages.map((img) => img.nodeId), { provider: config.provider }),
    });
    if (selection.overCap > 0) {
      return apiError(
        `${modelLabel} takes ${refCap} references; ${refCap + selection.overCap} are selected. Turn some off in Video Gen.`,
        400,
      );
    }
    const urlById = new Map(orderedImages.map((img) => [img.nodeId, img.url]));
    const referenceUrls = selection.sent.map((id) => urlById.get(id)!);
    // With nothing left out the prompt is numbered exactly as it was resolved; otherwise its tokens
    // count only what is sent, and a cited image left out is written as its name.
    if (selection.leftOut.length > 0) prompt = renderResolvedPrompt(resolved, selection.sent, singleTake);
    // D443 — say what each sent image is (product, location, person…), numbered over exactly what
    // is sent so it agrees with the prompt's own tokens; D445 — and no on-screen text on every model.
    const rolesLine = referenceRolesLine(
      selection.sent,
      roleLabels,
      roleDialectOfResolved(resolved, selection.sent, singleTake),
    );
    // The plan was measured against the model's whole-prompt ceiling (Kling: 3072) BEFORE these
    // lines, so they give way rather than push a passing prompt over it: roles first, then all.
    const maxChars = resolved.cuts ? multishotCapabilityFor(modelId).maxPromptChars : null;
    const fits = (text: string) => maxChars === null || text.length <= maxChars;
    prompt = [
      withRequestLines(prompt, { provider: config.provider, rolesLine }),
      withRequestLines(prompt, { provider: config.provider, rolesLine: "" }),
    ].find(fits) ?? prompt;
    // D634 — a clip that handles food gets the food avoid words, where the model takes an avoid list.
    if ("negative_prompt" in resolvedParams) {
      resolvedParams.negative_prompt = withFoodNegative(String(resolvedParams.negative_prompt ?? ""), prompt);
    }
    // If model doesn't support end frame, clear it
    if (!config.imageInputs.endFrame) endFrameUrl = undefined;

    // D97: reject rather than correct. The UI evaluates these same rules and should never let an
    // illegal combination reach here — this is the backstop for callers that bypass it, which is
    // how 13 Veo generations were spent on references at duration 4 or 6.
    //
    // Placed after the capping above on purpose: the state here is stricter than the client's,
    // counting references that actually resolved to URLs and survived the model's limit, not
    // roles that were merely assigned. Placed before insertGeneration and reserveCredits so a
    // rejected request neither records a generation nor touches the org's credit balance.
    const violation = validateAgainstRules(config.rules, {
      params: resolvedParams,
      hasStartFrame: Boolean(startFrameUrl),
      hasEndFrame: Boolean(endFrameUrl),
      referenceCount: referenceUrls.length,
    });
    if (violation) return apiError(violation, 400);

    // D299 — on Seedance, the presenter's voice goes in as an audio reference, and the text binds
    // it ("@Audio 1", timbre only). After the rules check, so a refused request never makes one.
    // D687 — a plan with lines sends each speaker's own voice instead, and says which line is in
    // which ("in the voice of @Audio 2"), so the prompt is built again with those numbers.
    const spokenPlan = resolved.cuts && (promptNode.activeOutput as MultishotPlan).lines?.length
      ? (promptNode.activeOutput as MultishotPlan)
      : null;
    const speakers = config.provider === "seedance" && spokenPlan
      ? await speakerVoicesForSeedance(promptNode.nodeId, promptUpstream, spokenPlan)
      : null;
    const presenterVoice = config.provider === "seedance" && !spokenPlan
      ? await presenterVoiceForSeedance(promptNode.nodeId, promptUpstream)
      : null;
    if (speakers) {
      const voiced = renderResolvedPrompt(resolved, selection.sent, singleTake, { voiceRefs: speakers.voiceRefs });
      prompt = [
        withRequestLines(voiced, { provider: config.provider, rolesLine }),
        withRequestLines(voiced, { provider: config.provider, rolesLine: "" }),
      ].find(fits) ?? voiced;
    }
    const voiceText = speakers?.text ?? presenterVoice?.text ?? "";
    let requestPrompt = voiceText ? `${prompt}\n\n${voiceText}` : prompt;
    const referenceAudioUrl = presenterVoice?.referenceAudioUrl ?? undefined;
    const referenceAudioUrls = speakers?.urls;
    // D687 — a silent shot's avoid words: the model's own field where it has one, else said in the
    // prompt. Kling's shot list has no room for a shared line; its shot already says it in words.
    if (isSilentShotPrompt(requestPrompt)) {
      if ("negative_prompt" in resolvedParams) {
        const have = String(resolvedParams.negative_prompt ?? "").trim();
        if (!have.includes(SILENT_SHOT_AVOID)) {
          resolvedParams.negative_prompt = [have, SILENT_SHOT_AVOID].filter(Boolean).join(", ");
        }
      } else if (!(resolved.cuts && multishotCapabilityFor(modelId).shotFormat === "triple")) {
        requestPrompt = `${requestPrompt}\n\n${avoidClause(SILENT_SHOT_AVOID)}`;
      }
    }

    // D557 — the price row this run is reserved and charged with; no row, no run.
    const price = currentPrice(catalog, modelId, new Date());
    if (!price) return apiError(NO_PRICE_MESSAGE, 409);

    // Insert generation record (status: 'running')
    const generation = await insertGeneration({
      nodeId,
      orgId: effectiveOrgId,
      clientId,
      userId: caller.userId,
      userEmail: caller.email,
      type: "video",
      modelUsed: modelId,
      modelPriceId: price.id,
      paramsSnapshot: resolvedParams,
      inputsSnapshot: {
        promptNodeId: promptNode.nodeId,
        promptNodeType: promptNode.type,
        promptVersionId: promptNode.versionId,
        prompt: requestPrompt,
        // D472 — what Omni's request adds around the prompt (composeOmniPrompt), recorded so the
        // "Sent to model" pane shows the sound and text lines the model actually got.
        ...(config.provider === "gemini" ? { addedOnSend: [soundDesignClause(requestPrompt), NO_ON_SCREEN_TEXT_LINE] } : {}),
        startFrameUrl,
        endFrameUrl,
        referenceUrls,
        ...(presenterVoice ? { presenter: { avatarId: presenterVoice.avatarId, referenceAudioUrl: referenceAudioUrl ?? null } } : {}),
        // D687 — whose voices were sent, in @Audio order.
        ...(speakers ? { speakers: speakers.avatarIds.map((avatarId, i) => ({ avatarId, referenceAudioUrl: speakers.urls[i] })) } : {}),
      },
    });

    try {
      const durationSeconds = Number(resolvedParams.seconds ?? resolvedParams.duration ?? 0);
      const audioEnabled = isVideoAudioEnabled(resolvedParams.audio);
      const resolution = asResolutionString(resolvedParams.resolution);
      // D551 — Omni also bills every image it is sent, and its thinking.
      const images = (startFrameUrl ? 1 : 0) + (endFrameUrl ? 1 : 0) + referenceUrls.length;
      const estimateUsd = videoEstimateUsd(price, { durationSeconds, audioEnabled, resolution, images });
      if (estimateUsd === null) {
        console.error(`[video-generate] no cost estimate for ${modelId}`, { durationSeconds, audioEnabled, resolution, images });
        throw new Error(NO_ESTIMATE_MESSAGE);
      }
      // D571 — reserved with the credit settings live now, from the catalog read above.
      const estimatedCredits = creditsFromUsd(estimateUsd, creditSettingsAt(catalog, new Date(generation.created_at)));
      const reservation = await reserveCredits(effectiveOrgId, generation.id, estimatedCredits);
      if (!reservation.ok) {
        throw creditLimitError(reservation.reason);
      }

      // Fire Trigger.dev task (no await — the task runs in the background)
      await tasks.trigger("video-generate", {
        generationId: generation.id,
        modelId,
        prompt: requestPrompt,
        startFrameUrl,
        endFrameUrl,
        referenceUrls,
        ...(referenceAudioUrl ? { referenceAudioUrl } : {}),
        ...(referenceAudioUrls?.length ? { referenceAudioUrls } : {}),
        params: resolvedParams,
        mockMode,
      });

      return apiOk({ generationId: generation.id }, 202);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Video generation failed";
      await failGeneration({ generationId: generation.id, error: message }).catch(() => null);
      await refundReservation({ orgId: effectiveOrgId, generationId: generation.id }).catch(() => null);
      const status = e instanceof CreditLimitError ? 402 : 500;
      return apiError(message, status);
    }
  });
}
