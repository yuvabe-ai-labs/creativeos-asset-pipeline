import type { ClipLook, ClipTransitions, HeardWord, Reel } from "../schema";
import { readClipTransitions, readHeardWords, readLook, readStressed } from "./rows";
import { captionWords } from "./words";

// What the board's preview of a reel draws (D734): the reel's newest ready clip, the caption words
// as the finish run would draw them (captionWords, the run's own function), and the clip's kept
// ranking of words to stress. The page picks the stressed words itself from the ranking and the
// lines of the style on screen, with the function the worker uses. It places them, too, from what
// was found in the clip when it was finished (D738): `look` is null for a clip not looked at, and
// the preview never asks for a look. It plays the transitions, too (D739): `transitions` is the clip's
// kept cuts and ranking, and the page picks from them with the tiles on screen, as the worker does.
// It is null for a clip finished before transitions, and the preview never asks a model.

export type FinishPreviewData = { versionId: string; clipUrl: string; words: HeardWord[]; ranked: number[]; look: ClipLook | null; transitions: ClipTransitions | null };
export type PreviewDeps = {
  /** The heard words, the ranking, what was found in the clip and its transitions, kept on its finish; null when it has no finish. */
  getHeard: (versionId: string) => Promise<{ words: unknown; stressed: unknown; look: unknown; transitions?: unknown } | null>;
  getScript: (versionId: string) => Promise<string[]>;
};

/** Null when the reel has no ready upright clip, or that clip has not been listened to. Only the
 *  newest ready clip is read: an older version is read-only and has no preview. */
export async function previewOf(reel: Pick<Reel, "clips">, deps: PreviewDeps): Promise<FinishPreviewData | null> {
  const newest = [...reel.clips].reverse().find((c) => c.status === "ready" && c.videoUrl);
  if (!newest?.videoUrl || newest.shape !== "9:16") return null;
  const [kept, script] = await Promise.all([deps.getHeard(newest.id), deps.getScript(newest.id)]);
  const heard = kept ? readHeardWords(kept.words) : null;
  if (heard === null) return null;
  const { shown } = captionWords(heard, script, newest.seconds);
  const ranked = [...new Set((readStressed(kept?.stressed) ?? []).filter((i) => i < shown.length))];
  return { versionId: newest.id, clipUrl: newest.videoUrl, words: shown, ranked, look: readLook(kept?.look), transitions: readClipTransitions(kept?.transitions) };
}
