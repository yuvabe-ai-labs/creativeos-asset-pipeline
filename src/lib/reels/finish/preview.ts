import type { HeardWord, Reel } from "../schema";
import { readHeardWords, readStressed } from "./rows";
import { captionWords } from "./words";

// What the board's preview of a reel draws (D734): the reel's newest ready clip, the caption words
// as the finish run would draw them (captionWords, the run's own function), and the clip's kept
// ranking of words to stress. The page picks the stressed words itself from the ranking and the
// lines of the style on screen, with the function the worker uses.

export type FinishPreviewData = { versionId: string; clipUrl: string; words: HeardWord[]; ranked: number[] };
export type PreviewDeps = {
  /** The heard words and the ranking kept on a clip's finish; null when it has no finish. */
  getHeard: (versionId: string) => Promise<{ words: unknown; stressed: unknown } | null>;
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
  return { versionId: newest.id, clipUrl: newest.videoUrl, words: shown, ranked };
}
