import { asResolutionString } from "@/lib/video-gen/cost";
import "server-only";
import { tasks } from "@trigger.dev/sdk";
import { getAiCatalog } from "@/lib/ai-models/catalog";
import type { Avatar } from "@/lib/avatars/schema";
import { availableCredits } from "@/lib/billing/available";
import { creditLimitError } from "@/lib/billing/credit-limit-error";
import { getAvatar } from "@/lib/db/avatars";
import { CreditLimitError, refundReservation, reserveCredits } from "@/lib/db/credit-transactions";
import { failGeneration, failStaleReelVideo, insertGeneration, isReelVideoBusy } from "@/lib/db/generations";
import { getReelForRun } from "@/lib/db/reels";
import { isProductPictureUrl, isReelPersonUrl } from "@/lib/storage";
import { CLIP_BUSY, CLIP_FAILED, CLIP_PROMPT_TASK } from "../constants";
import type { ClipAvatar, ClipRecord, ClipSheetRecord, ClipStep, MakeClipBody } from "../schema";
import { avatarFits, SEEDANCE_NO_PHOTO, madeWithSeedream, rewritesPrompt } from "./models";
import type { ClipPromptPayload } from "./prompt-run";
import { clipPrice } from "./price";
import { clipPrompt } from "./prompt";
import { ClipRefused } from "./refused";
import { logClip } from "./log";
import { clipReferences, clipRefusal, clipSeconds, needsAvatar } from "./request";
import { sendablePictures } from "./sendable";
import { makeSheet } from "./sheet";
import { sheetPixels, sheetPlan } from "./sheet-plan";

export { ClipRefused } from "./refused";

// Make it and Try again (D708): one paid video run of the reel's whole board. Every check comes
// before the run is recorded, so a refusal records and reserves nothing. Two presses at once are
// decided by the database: only one running video run per reel (generations_one_reel_video_running).

type Deps = { trigger?: typeof tasks.trigger; sendable?: typeof sendablePictures; sheet?: typeof makeSheet };

export const CLIP_CANT_USE = "That can't be used.";

/** The avatar the browser named, as the server finds it: a brand avatar's own front, the reel's own
 *  person (any picture made as this reel's person, so a clip can be tried again with an earlier
 *  one), or a picture that is the reel's or was uploaded under this brand's product pictures. */
function resolveAvatar(
  sent: MakeClipBody["avatar"], found: Avatar | null, pictures: readonly string[], clientId: string, reelId: string,
): { avatar: ClipAvatar | null; madeWithSeedream: boolean } {
  if (!sent) return { avatar: null, madeWithSeedream: false };
  if (sent.kind === "avatar") {
    if (!found || found.archivedAt !== null || !found.front) throw new ClipRefused(CLIP_CANT_USE, 400);
    const source = found.front.source;
    return {
      avatar: { kind: "avatar", avatarId: found.id, url: found.front.url },
      madeWithSeedream: madeWithSeedream(source),
    };
  }
  // The reel's person is made on the Seedream model, by this app, so Seedance takes it.
  if (isReelPersonUrl(sent.url, clientId, reelId)) return { avatar: { kind: "picture", url: sent.url }, madeWithSeedream: true };
  if (!pictures.includes(sent.url) && !isProductPictureUrl(sent.url, clientId)) throw new ClipRefused(CLIP_CANT_USE, 400);
  return { avatar: { kind: "picture", url: sent.url }, madeWithSeedream: false };
}

/** Starts one clip of a reel. Throws ClipRefused with the sentence and status to answer with. */
export async function startClip(args: {
  orgId: string; clientId: string; reelId: string; userId: string; userEmail: string | null; body: MakeClipBody; mock?: boolean;
}, deps: Deps = {}): Promise<{ clipId: string }> {
  const trigger = deps.trigger ?? tasks.trigger;
  const { orgId, clientId, reelId, userId, userEmail, body } = args;
  logClip("1 asked", { reelId, model: body.modelId, shape: body.shape, avatar: body.avatar?.kind ?? "none", unticked: body.skipped.length, mock: args.mock === true });

  const [found, catalog, brandAvatar, left] = await Promise.all([
    getReelForRun(reelId),
    getAiCatalog(),
    body.avatar?.kind === "avatar" ? getAvatar(clientId, body.avatar.avatarId) : Promise.resolve(null),
    availableCredits(orgId),
  ]);
  if (!found || found.reel.clientId !== clientId) throw new ClipRefused("Not found", 404);
  const { reel } = found;
  const pictures = reel.pictures;

  const resolved = resolveAvatar(body.avatar, brandAvatar, pictures, clientId, reelId);
  // Only a person on screen has an avatar (D706): one sent for hands or nothing on screen is not used.
  const avatar = needsAvatar(reel.onScreen) ? resolved.avatar : null;
  if (avatar && !avatarFits(body.modelId, resolved.madeWithSeedream)) throw new ClipRefused(SEEDANCE_NO_PHOTO, 400);
  // Only the reel's own pictures can be left out; anything else the browser sent is dropped.
  const skipped = [...new Set(body.skipped)].filter((u) => pictures.includes(u));

  // Priced without the storyboard sheet: the cost shown beside Make it never counts it.
  const base = clipReferences({ modelId: body.modelId, pictures, skipped, avatar, sheet: null });
  const seconds = clipSeconds(reel.shots);
  const priced = await clipPrice(body.modelId, { seconds, images: base.urls.length, shape: body.shape, resolution: body.resolution }, catalog);
  if (priced instanceof ClipRefused) throw priced;
  logClip("2 priced", { reelId, seconds, picturesSent: base.urls.length, credits: priced.credits, creditsLeft: left });

  const refusal = clipRefusal({ reel, modelId: body.modelId, label: priced.label, limits: priced.limits, avatar, pictureCount: pictures.length, skipped });
  if (refusal) throw new ClipRefused(refusal, 409);
  // Too few credits is refused here, before anything is recorded: a failed run would read as a failed
  // clip. The reservation below stays the backstop for a press that races another spend.
  if (left !== null && priced.credits > left) throw new ClipRefused(creditLimitError("short").message, 402);

  // D745 — the board's sketches go as one storyboard sheet, the first picture. It is an extra: when
  // it can't be sent the clip is made without it, and the run keeps why.
  const made = asResolutionString(priced.params.resolution);
  const plan = sheetPlan({ shots: reel.shots, shape: body.shape, room: priced.maxPictures - base.urls.length });
  const sheetUrl = plan.ok
    ? await (deps.sheet ?? makeSheet)({ urls: plan.urls, grid: plan.grid, size: sheetPixels(made), clientId, reelId })
    : null;
  const grid = plan.ok && sheetUrl ? plan.grid : null;
  const sheet: ClipSheetRecord = grid ? { sent: true } : { sent: false, miss: plan.ok ? "failed" : plan.miss };
  logClip(sheet.sent ? "2b the storyboard goes as the first picture" : "2b no storyboard goes", { reelId, ...(sheet.sent ? { panels: reel.shots.length } : { miss: sheet.miss }) });
  const refs = clipReferences({ modelId: body.modelId, pictures, skipped, avatar, sheet: sheetUrl });

  // Still nothing recorded: a picture that can't be made ready refuses the press, it never fails a run.
  const sentUrls = await (deps.sendable ?? sendablePictures)(refs.urls, clientId);

  // A run that died without a word (past CLIP_STUCK_MS) is failed here and given back, so this press can start.
  const stale = await failStaleReelVideo(reelId);
  if (stale) {
    logClip("an older run that never finished was failed and refunded", { reelId, generationId: stale.generationId });
    await refundReservation({ orgId: stale.orgId, generationId: stale.generationId });
  }

  // The product's pictures only: never the sheet, never the avatar's.
  const sent = base.avatarIndex === null ? base.urls : base.urls.slice(0, base.avatarIndex);
  const words = { modelId: body.modelId, reel, pictureCount: sent.length };
  const prompt = clipPrompt({ ...words, avatarIndex: refs.avatarIndex, sheet: grid });
  // What the clip is made from if the video model refuses the sheet.
  const withoutFirst = grid
    ? { prompt: clipPrompt({ ...words, avatarIndex: base.avatarIndex, sheet: null }), referenceUrls: sentUrls.slice(1) }
    : null;
  const clip: ClipRecord = { shape: body.shape, ...(made ? { resolution: made } : {}), seconds, avatar, skipped, pictures: sent, shots: reel.shots.map((s) => s.text) };
  // D744 — a Seedance clip's prompt is rewritten in the background before the clip is made. The run
  // is recorded with the builder's prompt either way: it is what is sent when the rewrite is not used.
  const rewrites = rewritesPrompt(body.modelId) && args.mock !== true;
  const firstStep: ClipStep[] = [{ key: "prompt", result: null }];

  let generationId: string;
  try {
    const generation = await insertGeneration({
      reelId, orgId, clientId, userId, userEmail, type: "video", modelUsed: body.modelId, modelPriceId: priced.price.id,
      paramsSnapshot: priced.params, inputsSnapshot: { prompt, referenceUrls: sentUrls, clip, sheet, ...(rewrites ? { steps: firstStep } : {}) },
    });
    generationId = generation.id;
    logClip("3 recorded", { reelId, generationId });
  } catch (e) {
    // The unique index is the only guard against two presses: nothing has been reserved yet.
    if (isReelVideoBusy(e)) {
      logClip("refused: a clip is already being made for this reel", { reelId });
      throw new ClipRefused(CLIP_BUSY, 409);
    }
    throw e;
  }

  try {
    const reservation = await reserveCredits(orgId, generationId, priced.credits);
    if (!reservation.ok) throw creditLimitError(reservation.reason);
    logClip("4 credits reserved", { reelId, generationId, credits: priced.credits });
    const video = { generationId, modelId: body.modelId, prompt, referenceUrls: sentUrls, params: priced.params, ...(withoutFirst ? { withoutFirst } : {}) };
    const rewrite: ClipPromptPayload = { ...video, recordFor: { orgId, clientId, userId, userEmail } };
    const task = rewrites ? CLIP_PROMPT_TASK : "video-generate";
    const handle = rewrites ? await trigger(task, rewrite) : await trigger(task, { ...video, mockMode: args.mock === true });
    // From here a background task makes the video (for Seedance, after the prompt is rewritten); its
    // result comes back to the video webhook, which logs steps 6 to 9. A public address is needed
    // for that: it never arrives on localhost.
    logClip(`5 handed to the background task ${task}`, { reelId, generationId, runId: (handle as { id?: string } | undefined)?.id ?? null });
    return { clipId: generationId };
  } catch (e) {
    // The failed run is the failed clip; whatever was reserved goes back (a refund is idempotent).
    console.error("[reel-clip] could not start: the run is failed and its credits given back", { reelId, generationId, error: e instanceof Error ? e.message : e });
    await failGeneration({ generationId, error: CLIP_FAILED }).catch(() => null);
    await refundReservation({ orgId, generationId }).catch(() => null);
    if (e instanceof CreditLimitError) throw new ClipRefused(e.message, 402);
    throw new ClipRefused(CLIP_FAILED, 502);
  }
}
