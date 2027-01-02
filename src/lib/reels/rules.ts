import { answerAsList } from "@/lib/products/answers";
import type { ProductDetails } from "@/lib/products/schema";
import { angleFields } from "@/lib/templates/fields";
import type { ScaffoldField, TemplateConcept } from "@/lib/templates/schema";
import { REEL_LIMITS, REEL_STUCK_MS, SKETCH_RUNNING_TIMEOUT_MS } from "./constants";
import type { ClipFinish, ClipStatus, EndMade, EndWords, FinishSettings, FinishStatus, ReelClip, ReelGroup, ReelIdea, ReelStatus, SketchStatus } from "./schema";

// Pure rules of a reel from a template: no reads, no writes.

const norm = (s: string) => s.trim().toLowerCase();

/** The switched-on concepts that suit a product's type. A concept with no types suits every type. */
export function conceptsForProduct(concepts: TemplateConcept[], productType: string): TemplateConcept[] {
  const type = norm(productType);
  return concepts.filter((c) => c.active && (c.productTypes.length === 0 || c.productTypes.some((t) => norm(t) === type)));
}

/** Stories as typed: one per line, at most five, each cut to its limit. */
export function parseStories(text: string): string[] {
  return text.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, REEL_LIMITS.stories).map((s) => s.slice(0, REEL_LIMITS.storyChars));
}

/** How many different ideas a product's answers allow, up to five. `short` is the first angle
 *  detail with no answer: then there is no room at all. */
export function ideaRoom(details: ProductDetails, fields: readonly ScaffoldField[]): { count: number; short: ScaffoldField | null } {
  let count = 1;
  for (const field of angleFields(fields)) {
    const answers = answerAsList(details, field.key).values.length;
    if (answers === 0) return { count: 0, short: field };
    count = Math.min(REEL_LIMITS.ideas, count * answers);
  }
  return { count, short: null };
}

/** Whether one more idea may be ticked: up to three. An idea that breaks a rule says so on its
 *  row and can still be ticked: the person decides (D717). */
export function canTick(ticked: readonly ReelIdea[]): boolean {
  return ticked.length < REEL_LIMITS.ticked;
}

/** A sketch left "drawing" past its limit has failed: its run died without saying so. */
export function sketchStatusNow(status: SketchStatus, startedAt: string | null, now: number): SketchStatus {
  if (status !== "drawing" || !startedAt) return status;
  return now - Date.parse(startedAt) > SKETCH_RUNNING_TIMEOUT_MS ? "failed" : status;
}

/** A reel written or drawn for longer than its task can run has stopped, so it can be tried again or removed. */
export function reelStatusNow(status: ReelStatus, updatedAt: string, now: number): ReelStatus {
  if (!isReelLive({ status })) return status;
  return now - Date.parse(updatedAt) > REEL_STUCK_MS ? "failed" : status;
}

/** The same caption style, the same set of transitions in any order (D739), and the same end card (D740). */
export function sameFinishSettings(a: FinishSettings, b: FinishSettings): boolean {
  return a.captionStyle === b.captionStyle && a.transitions.length === b.transitions.length && a.transitions.every((kind) => b.transitions.includes(kind))
    && a.endCard === b.endCard && a.useName === b.useName;
}

/** The same end card words, both none counting as the same (D740). */
export const sameEndWords = (a: EndWords | null, b: EndWords | null): boolean =>
  a === b || (a !== null && b !== null && a.line === b.line && a.button === b.button && a.where === b.where);

/** Whether there is anything for an end card to say: where to buy alone is not enough. */
export const hasEndWords = (words: EndWords | null): words is EndWords => words !== null && (words.line !== "" || words.button !== "");

/** Whether a finish made now would leave the end card out and wait for the brand's logo: one rule, for the
 *  list, the board and the run. A skip (`useName`) counts only while the brand has no logo. */
export const endWaits = (settings: Pick<FinishSettings, "endCard" | "useName">, hasLogo: boolean): boolean =>
  settings.endCard !== "none" && !settings.useName && !hasLogo;

type EndNow = { settings: FinishSettings; words: EndWords | null; hasLogo: boolean };

/** The end card a finish made now would have (D740). A skip leaves the
 *  brand's name only while the brand has no logo: a logo added later is used. */
export function expectedEnd({ settings, words, hasLogo }: EndNow): EndMade {
  if (settings.endCard === "none") return { state: "off" };
  if (endWaits(settings, hasLogo)) return { state: "waiting" };
  if (!hasEndWords(words)) return { state: "no-words" };
  return { state: "made", words, mark: hasLogo ? "logo" : "name" };
}

/** A name drawn because the logo could not be used counts as the logo: making the reel again would only
 *  find the same file. A replaced logo is picked up at the reel's next finish. */
const sameEnd = (expected: EndMade, made: EndMade): boolean =>
  expected.state === "made" && made.state === "made"
    ? (expected.mark === made.mark || (made.unusable === true && made.mark === "name" && expected.mark === "logo"))
      && sameEndWords(expected.words, made.words)
    : expected.state === made.state;

/** Whether a finished file is what a finish made now would give, so Finish again is not offered. One made
 *  before end cards (`end` null) keeps its file until a setting changes or its reel gets words. One whose
 *  end card could not be made ("failed") is never current: no finish is expected to end so. One whose
 *  transitions were never chosen is not current while a transition tile is on (D740). */
export function finishIsCurrent(made: { settings: FinishSettings; end: EndMade | null; owesTransitions?: boolean }, now: EndNow): boolean {
  if (!sameFinishSettings(made.settings, now.settings)) return false;
  if (made.owesTransitions === true && now.settings.transitions.length > 0) return false;
  return made.end === null ? !hasEndWords(now.words) : sameEnd(expectedEnd(now), made.end);
}

/** Why Finish again is offered for a finished reel, for the line over it; null when its file is current.
 *  "settings": a setting or a word differs from what it was made with. "logo": only the brand's logo is new.
 *  "end-card": only its end card is missing. Transitions never chosen have a line of their own (finishOwesTransitions). */
export type FinishAgainFor = "settings" | "logo" | "end-card";
export function finishAgainFor(made: { settings: FinishSettings; end: EndMade | null }, now: EndNow): FinishAgainFor | null {
  if (finishIsCurrent(made, now)) return null;
  const { end } = made;
  // No words on the reel now, where the file has some, is words that could not be kept, not a change.
  const otherWords = end === null || end.state === "no-words" ? hasEndWords(now.words)
    : end.state === "made" && now.words !== null && !sameEndWords(end.words, now.words);
  if (otherWords || !sameFinishSettings(made.settings, now.settings)) return "settings";
  const withoutLogo = end?.state === "waiting" || (end?.state === "made" && end.mark === "name");
  return now.hasLogo && withoutLogo ? "logo" : "end-card";
}

/** A finished reel whose transitions were never chosen, while a transition tile is on (D740): it is
 *  offered Finish again, and the press is let through, though its look has not changed. */
export function finishOwesTransitions(finish: ClipFinish | null | undefined, settings: Pick<FinishSettings, "transitions">): boolean {
  return finish?.status === "done" && finish.owesTransitions === true && settings.transitions.length > 0;
}

/** Who a reel waits for (D728): working while its board is written or drawn, its clip is made, or
 *  that clip is finished; needs you when any of those failed; done once its newest clip is ready
 *  and finished. A ready clip with no finish (a wide clip, a reel made before finishing) is done.
 *  `finish` is the newest ready clip's, so it counts only while that clip is the reel's newest.
 *  A finished reel whose end card waits for a logo needs you too (D740). */
export function reelGroup(row: { status: ReelStatus; clip: ClipStatus | null; finish?: FinishStatus | null; waits?: boolean }): ReelGroup {
  if (isReelLive(row) || row.clip === "making") return "working";
  if (row.status === "failed" || row.clip === "failed") return "needs_you";
  if (row.clip !== "ready") return "needs_you";
  if (row.finish === "working") return "working";
  return row.finish === "failed" || row.waits ? "needs_you" : "done";
}

/** The reel's newest ready clip is being finished, and no newer clip is being made: what the board
 *  shows lines for. An older version never counts: it is read-only. A newer clip that failed to be
 *  made changes nothing, since the board still shows the ready one. */
export function isReelFinishing(reel: { clips: readonly { status: ClipStatus; finish: { status: FinishStatus } | null }[] }): boolean {
  if (reel.clips.some((c) => c.status === "making")) return false;
  const newest = [...reel.clips].reverse().find((c) => c.status === "ready");
  return newest?.finish?.status === "working";
}

/** The last clip of a reel: the one being made or failed, else the newest ready one. */
export function latestClip(clips: readonly ReelClip[]): ReelClip | null {
  return clips.length > 0 ? clips[clips.length - 1] : null;
}

/** Busy: its board is being written or drawn, or a clip is being made. */
export function isReelBusy(reel: { status: ReelStatus; clips: readonly { status: ClipStatus }[] }): boolean {
  return isReelLive(reel) || reel.clips.some((c) => c.status === "making");
}

/** Shots may be added or moved, and the lines rewritten, only on a ready board with no clip being made. Removing: canRemoveShot. */
export function canEditShots(reel: { status: ReelStatus; clips: readonly { status: ClipStatus }[] }): boolean {
  return reel.status === "ready" && !reel.clips.some((c) => c.status === "making");
}

/** A shot may be removed on a ready board, and also on one that needs a fix (D721): a shot whose
 *  sketch won't draw can be taken out. Never while the board is written or drawn, or a clip is made. */
export function canRemoveShot(reel: { status: ReelStatus; clips: readonly { status: ClipStatus }[] }): boolean {
  return (reel.status === "ready" || reel.status === "failed") && !reel.clips.some((c) => c.status === "making");
}

export function isReelLive(reel: { status: ReelStatus }): boolean {
  return reel.status === "writing" || reel.status === "drawing";
}
