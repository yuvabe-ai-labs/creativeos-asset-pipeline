import "server-only";
import { getReelForRun } from "@/lib/db/reels";
import { insertVersion } from "@/lib/db/versions";
import { uploadReelClip } from "@/lib/storage";
import { videoDownloadHeaders } from "@/lib/video-gen/download-headers";
import { isVideoSucceeded, settleFinishedVideo, type CompleteGenerationInput } from "@/lib/generations/complete";
import { CLIP_FAILED, CLIP_PERSON_REFUSED } from "@/lib/reels/constants";
import type { GenerationRow } from "@/lib/db/types";

// explainSeedanceError's words for a reference Seedance refused as a real person.
const PERSON_REFUSED_WORDS = "appear to show a real person";

/** What a person reads for a failed clip. The raw reason (a vendor message, a URL) stays in the log. */
export function plainClipFailure(raw: string): string {
  return raw.includes(PERSON_REFUSED_WORDS) ? CLIP_PERSON_REFUSED : CLIP_FAILED;
}

/** D711 — a reel's finished video, the canvas video's steps with the reel in the node's place: stored
 *  under the reel, kept as a version the reel owns, and settled by the same function. There is no
 *  active pointer to move: a reel's latest clip is its newest version. */
export async function completeReelClip(
  generation: GenerationRow,
  input: CompleteGenerationInput,
  deps: { failAndRefund: (generationId: string, orgId: string, error: string) => Promise<void> },
): Promise<void> {
  const { failAndRefund } = deps;
  const generationId = input.generationId;
  const reelId = generation.reel_id;
  const found = reelId ? await getReelForRun(reelId) : null;
  // The same backstop as the node path (D79): the agency that paid must still own the reel.
  if (!reelId || !found || found.orgId !== generation.org_id) {
    console.error("[completeReelClip] reel missing or of another agency — dropping", {
      generationId,
      reelId,
      recordedOrgId: generation.org_id,
      currentOrgId: found?.orgId ?? null,
    });
    await failAndRefund(generationId, generation.org_id, "Dropped: the reel is gone or no longer in the agency that paid").catch((e) => {
      console.error("[completeReelClip] failAndRefund failed on the dropped path", { error: e });
    });
    return;
  }

  // A failed generation is the failed clip: nothing else is written.
  if (input.status === "failed") {
    console.error("[completeReelClip] clip failed", { generationId, error: input.error });
    await failAndRefund(generationId, generation.org_id, plainClipFailure(input.error));
    return;
  }
  if (!isVideoSucceeded(input)) {
    console.error("[completeReelClip] a result that is not a plain video", { generationId, kind: input.kind });
    await failAndRefund(generationId, generation.org_id, CLIP_FAILED);
    return;
  }

  let storedVideoUrl: string;
  try {
    const response = await fetch(input.videoUrl, { headers: videoDownloadHeaders(generation.model_used) });
    if (!response.ok) throw new Error(`Failed to download video from provider: ${response.status}`);
    const body = Buffer.from(await response.arrayBuffer());
    storedVideoUrl = (await uploadReelClip({ clientId: found.reel.clientId, reelId, generationId, body, contentType: "video/mp4" })).url;
  } catch (e) {
    console.error("[completeReelClip] could not store the clip", { generationId, error: e instanceof Error ? e.message : e });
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
  await settleFinishedVideo({ generation, input, storedVideoUrl, versionId: version.id });
}
