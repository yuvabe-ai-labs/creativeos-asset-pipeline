import type { ReelFinishRow } from "@/lib/db/types";
import type { ClipLook, ClipTransitions, HeardWord, ShotText } from "../schema";
import { FinalFinishFailure } from "./errors";
import { readClipTransitions, readLook, readStressed } from "./rows";
import type { FinishDeps, FinishPayload } from "./run";

// What a finish keeps on its row so no later finish of the clip pays for it again (rule 12): the
// heard words, the ranking of words to stress, what was found in the clip, and its cuts with the
// model's ranking of transitions (D739). Each is read back when it is kept, else asked for and kept.
// Only the heard words fail the finish when they cannot be kept; everything else goes on without it.

/** How many times what was paid for is saved before giving up. */
const SAVE_TRIES = 3;

export const failed = (payload: FinishPayload, e: unknown) => ({ versionId: payload.versionId, error: e instanceof Error ? e.message : String(e) });
export const recordFor = (payload: FinishPayload, row: ReelFinishRow) => ({ orgId: row.org_id, clientId: payload.clientId });

/** Saves something that was paid for, tried again in place. Throws the last failure when it never lands. */
export async function saveTrying<T>(save: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let i = 0; i < SAVE_TRIES; i++) {
    try {
      return await save();
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

/** Listening has been paid for by now, so the words must not be lost to a retry that would listen
 *  again (rule 12): the save is tried again in place, and if it never lands the finish fails for good. */
export async function keepWords(deps: FinishDeps, versionId: string, token: string, words: HeardWord[]): Promise<void> {
  try {
    await saveTrying(() => deps.saveWords(versionId, token, words));
  } catch (e) {
    throw new FinalFinishFailure(`the heard words could not be saved: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** The clip's ranking of words to stress: the one kept on the finish, or asked for now and kept.
 *  A ranking that fails, or that cannot be kept, never fails the finish: it goes on, and a failed
 *  ranking is not kept, so the next finish asks again. */
export async function rankedFor(payload: FinishPayload, deps: FinishDeps, row: ReelFinishRow, shown: HeardWord[], script: string[]): Promise<number[]> {
  const kept = readStressed(row.stressed);
  if (kept) return kept;
  let ranked: number[];
  try {
    ranked = await deps.rank({ words: shown, lines: script, product: await deps.getProductName(payload.reelId), recordFor: recordFor(payload, row) });
  } catch (e) {
    deps.log("[reel-finish] the ranking of words to stress failed; finishing with none", failed(payload, e));
    return [];
  }
  await deps.saveStressed(payload.versionId, payload.token, ranked).catch((e) =>
    deps.log("[reel-finish] the ranking could not be kept; the next finish asks again", failed(payload, e)));
  return ranked;
}

/** What was found in the clip: the look kept on the finish, or found now and kept. Like the
 *  ranking, a look that fails, or that cannot be kept, never fails the finish: it goes on with the
 *  captions where they always sat (null), and a failed look is not kept, so the next finish looks again. */
export async function lookFor(payload: FinishPayload, deps: FinishDeps, row: ReelFinishRow, clipFile: string, dir: string): Promise<ClipLook | null> {
  const kept = readLook(row.look);
  if (kept) return kept;
  let look: ClipLook;
  try {
    look = await deps.look({ clipFile, dir, product: await deps.getProductName(payload.reelId), recordFor: recordFor(payload, row) });
  } catch (e) {
    deps.log("[reel-finish] the look at the clip failed; finishing with the captions where they are", failed(payload, e));
    return null;
  }
  await deps.saveLook(payload.versionId, payload.token, look).catch((e) =>
    deps.log("[reel-finish] the look could not be kept; the next finish looks again", failed(payload, e)));
  return look;
}

/** The clip's cuts and how many shots its script has: kept on the finish, or measured now and kept
 *  at once, not yet ranked. Before the page is built: building it moves the clip's file. Cuts that
 *  cannot be measured never fail the finish: null, nothing is kept, and every cut is plain. */
export async function cutsFor(payload: FinishPayload, deps: FinishDeps, row: ReelFinishRow, clipFile: string, shots: number): Promise<ClipTransitions | null> {
  const kept = readClipTransitions(row.transitions);
  if (kept) return kept;
  let cuts: number[];
  try {
    cuts = await deps.cuts(clipFile);
  } catch (e) {
    deps.log("[reel-finish] the clip's cuts could not be measured; every cut is plain", failed(payload, e));
    return null;
  }
  const measured: ClipTransitions = { cuts, shots, ranked: null, order: [] };
  await deps.saveTransitions(payload.versionId, payload.token, measured).catch((e) =>
    deps.log("[reel-finish] the clip's cuts could not be kept; the next finish measures again", failed(payload, e)));
  return readClipTransitions(measured);
}

/** The cuts with the model's ranking of transitions (D739): asked for once a clip, only when the clip
 *  has one cut fewer than its script has shots, and kept. `failed`: the request failed, and the cuts
 *  stay unranked, so the next finish asks again. A ranking that cannot be kept is still used. */
export async function transitionsFor(payload: FinishPayload, deps: FinishDeps, row: ReelFinishRow, kept: ClipTransitions, shots: ShotText[]): Promise<{ kept: ClipTransitions; failed: boolean }> {
  if (kept.ranked !== null || kept.cuts.length === 0 || kept.cuts.length !== kept.shots - 1) return { kept, failed: false };
  let answer: { ranked: ClipTransitions["ranked"]; order: number[] };
  try {
    answer = await deps.rankTransitions({ shots, cuts: kept.cuts, product: await deps.getProductName(payload.reelId), recordFor: recordFor(payload, row) });
  } catch (e) {
    deps.log("[reel-finish] the request for transitions failed; every cut is plain", failed(payload, e));
    return { kept, failed: true };
  }
  // Nothing a model answers is used without cleaning (D726).
  const ranked = readClipTransitions({ ...kept, ranked: answer.ranked, order: answer.order }) ?? kept;
  await deps.saveTransitions(payload.versionId, payload.token, ranked).catch((e) =>
    deps.log("[reel-finish] the transitions could not be kept; the next finish asks again", failed(payload, e)));
  return { kept: ranked, failed: false };
}
