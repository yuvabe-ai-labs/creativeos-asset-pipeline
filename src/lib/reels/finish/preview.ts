import { createHash } from "node:crypto";
import type { ClipLook, ClipTransitions, EndWords, HeardWord, Reel } from "../schema";
import { readClipTransitions, readHeardWords, readLook, readStressed } from "./rows";
import { captionWords } from "./words";

// What the board's preview of a reel draws (D734): the reel's newest ready clip, the caption words
// as the finish run would draw them (captionWords, the run's own function), and the clip's kept
// ranking of words to stress. The page picks the stressed words itself from the ranking and the
// lines of the style on screen, with the function the worker uses. It places them, too, from what
// was found in the clip when it was finished (D738): `look` is null for a clip not looked at, and
// the preview never asks for a look. It plays the transitions, too (D739): `transitions` is the clip's
// kept cuts and ranking, and the page picks from them with the tiles on screen, as the worker does.
// It is null for a clip finished before transitions, and the preview never asks a model. It draws the
// end card, too (D740): `end` is the reel's words, the brand's name and its logo.

export type FinishPreviewData = { versionId: string; clipUrl: string; words: HeardWord[]; ranked: number[]; look: ClipLook | null; transitions: ClipTransitions | null;
  /** `words`: null until they are written. `logo`: its address on this app's own origin, so the page can read its pixels; null when the brand has none. */
  end: { words: EndWords | null; brandName: string; logo: string | null } };
export type PreviewDeps = {
  /** The heard words, the ranking, what was found in the clip and its transitions, kept on its finish; null when it has no finish. */
  getHeard: (versionId: string) => Promise<{ words: unknown; stressed: unknown; look: unknown; transitions?: unknown } | null>;
  getScript: (versionId: string) => Promise<string[]>;
};

/** The logo's address on this app's own origin. The short hash changes with the logo, so a browser never shows the old one. */
const logoAddress = (clientId: string, logoUrl: string) =>
  `/api/clients/${clientId}/logo/file?v=${createHash("sha256").update(logoUrl).digest("hex").slice(0, 8)}`;

/** Null when the reel has no ready upright clip, or that clip has not been listened to and the reel has
 *  no end card to show either. Only the newest ready clip is read: an older version is read-only and
 *  has no preview. */
export async function previewOf(reel: Pick<Reel, "clips" | "clientId" | "finishSettings" | "endWords">, brand: { name: string; logoUrl: string | null }, deps: PreviewDeps): Promise<FinishPreviewData | null> {
  const newest = [...reel.clips].reverse().find((c) => c.status === "ready" && c.videoUrl);
  if (!newest?.videoUrl || newest.shape !== "9:16") return null;
  const [kept, script] = await Promise.all([deps.getHeard(newest.id), deps.getScript(newest.id)]);
  const heard = kept ? readHeardWords(kept.words) : null;
  if (heard === null && reel.finishSettings.endCard === "none") return null;
  const { shown } = captionWords(heard ?? [], script, newest.seconds);
  const ranked = [...new Set((readStressed(kept?.stressed) ?? []).filter((i) => i < shown.length))];
  return { versionId: newest.id, clipUrl: newest.videoUrl, words: shown, ranked, look: readLook(kept?.look), transitions: readClipTransitions(kept?.transitions),
    end: { words: reel.endWords, brandName: brand.name, logo: brand.logoUrl ? logoAddress(reel.clientId, brand.logoUrl) : null } };
}
