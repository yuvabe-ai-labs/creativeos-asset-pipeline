import "server-only";
import { getReelForRun } from "@/lib/db/reels";
import { insertVersion } from "@/lib/db/versions";
import { uploadReelClip } from "@/lib/storage";
import { videoDownloadHeaders } from "@/lib/video-gen/download-headers";
import { isVideoSucceeded, settleFinishedVideo, type CompleteGenerationInput } from "@/lib/generations/complete";
import { CLIP_FAILED, CLIP_PERSON_REFUSED, CLIP_SHEET_REFUSED } from "@/lib/reels/constants";
import type { GenerationRow } from "@/lib/db/types";
import { startReelFinish } from "@/lib/reels/finish/start";
import { logClip } from "./log";
import { readClipRecord, readClipSheet } from "./rows";

// explainSeedanceError's words for a reference Seedance refused as a real person.
const PERSON_REFUSED_WORDS = "appear to show a real person";

// A refusal that names the first picture sent: "#1" among the pictures Seedance lists
// (explainSeedanceError), or the first item of reference_image_urls in fal's error for Happy Wan.
const FIRST_PICTURE_REFUSED = [/Reference images? (?:#\d+, )*#1(?!\d)/, /reference_image_urls\\?"\s*,\s*0\s*\]/];

/** What a person reads for a failed clip. The raw reason (a vendor message, a URL) stays in the log.
 *  `sheetSent` says the clip's first picture was its storyboard sheet (D749): a refusal of that
 *  picture is said as the storyboard's, whichever model refused it. */
export function plainClipFailure(raw: string, sheetSent = false): string {
  if (sheetSent && FIRST_PICTURE_REFUSED.some((p) => p.test(raw))) return CLIP_SHEET_REFUSED;
  return raw.includes(PERSON_REFUSED_WORDS) ? CLIP_PERSON_REFUSED : CLIP_FAILED;
}

/** D711 — a reel's finished video, the canvas video's steps with the reel in the node's place: stored
 *  under the reel, kept as a version the reel owns, and settled by the same function. There is no
 *  active pointer to move: a reel's latest clip is its newest version. */
export async function completeReelClip(
  generation: GenerationRow,
  input: CompleteGenerationInput,
  deps: { failAndRefund: (generationId: string, orgId: string, error: string) => Promise<void>; startFinish?: typeof startReelFinish },
): Promise<void> {
  const { failAndRefund, startFinish = startReelFinish } = deps;
  const generationId = input.generationId;
  const reelId = generation.reel_id;
  logClip("6 result arrived from the video provider", { reelId, generationId, status: input.status });
  const found = reelId ? await getReelForRun(reelId) : null;
  // The same backstop as the node path (D79): the agency that paid must still own the reel.
  if (!reelId || !found || found.orgId !== generation.org_id) {
    console.error("[reel-clip] the reel is gone or of another agency: dropped and refunded", {
      generationId,
      reelId,
      recordedOrgId: generation.org_id,
      currentOrgId: found?.orgId ?? null,
    });
    await failAndRefund(generationId, generation.org_id, "Dropped: the reel is gone or no longer in the agency that paid").catch((e) => {
      console.error("[reel-clip] could not fail and refund the dropped run", { error: e });
    });
    return;
  }

  // A failed generation is the failed clip: nothing else is written.
  if (input.status === "failed") {
    // The provider's own reason, whole: the person is shown a plain sentence in its place.
    console.error("[reel-clip] the provider failed the clip: failed and refunded", { reelId, generationId, error: input.error });
    await failAndRefund(generationId, generation.org_id, plainClipFailure(input.error, readClipSheet(generation.inputs_snapshot)?.sent === true));
    return;
  }
  if (!isVideoSucceeded(input)) {
    console.error("[reel-clip] a result that is not a plain video: failed and refunded", { generationId, kind: input.kind });
    await failAndRefund(generationId, generation.org_id, CLIP_FAILED);
    return;
  }

  let storedVideoUrl: string;
  try {
    const response = await fetch(input.videoUrl, { headers: videoDownloadHeaders(generation.model_used) });
    if (!response.ok) throw new Error(`Failed to download video from provider: ${response.status}`);
    const body = Buffer.from(await response.arrayBuffer());
    storedVideoUrl = (await uploadReelClip({ clientId: found.reel.clientId, reelId, generationId, body, contentType: "video/mp4" })).url;
    logClip("7 video stored", { reelId, generationId, bytes: body.length });
  } catch (e) {
    console.error("[reel-clip] could not store the clip: failed and refunded", { reelId, generationId, error: e instanceof Error ? e.message : e });
    await failAndRefund(generationId, generation.org_id, CLIP_FAILED);
    return;
  }

  const version = await insertVersion({
    reelId,
    // No session at this boundary (the Trigger.dev webhook): the run's starter is the maker.
    operatorUserId: generation.user_id,
    inputsUsed: generation.inputs_snapshot ?? {},
    paramsUsed: { ...(generation.params_snapshot ?? {}), durationSeconds: input.durationSeconds },
    modelUsed: generation.model_used,
    output: storedVideoUrl,
  });
  logClip("8 kept as a version of the reel", { reelId, generationId, versionId: version.id });
  await settleFinishedVideo({ generation, input, storedVideoUrl, versionId: version.id });
  logClip("9 done: the run is settled and charged", { reelId, generationId });
  // D724 — the clip is finished by itself, with nothing pressed. The clip is already kept and paid
  // for: a finish that cannot start is logged and never fails it (the board then has no finish to show).
  try {
    const started = await startFinish({
      orgId: found.orgId, clientId: found.reel.clientId, reelId, versionId: version.id, clipUrl: storedVideoUrl,
      shape: readClipRecord(generation.inputs_snapshot)?.shape ?? "9:16",
    });
    logClip("10 finish", { reelId, generationId, versionId: version.id, started });
  } catch (e) {
    console.error("[reel-clip] the finish could not be started; the clip is kept as it was made", { reelId, generationId, error: e instanceof Error ? e.message : e });
  }
}
