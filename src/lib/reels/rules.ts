import { answerAsList } from "@/lib/products/answers";
import type { ProductDetails } from "@/lib/products/schema";
import { angleFields } from "@/lib/templates/fields";
import type { ScaffoldField, TemplateConcept } from "@/lib/templates/schema";
import { REEL_LIMITS, REEL_STUCK_MS, SKETCH_RUNNING_TIMEOUT_MS } from "./constants";
import type { ReelGroup, ReelIdea, ReelStatus, SketchStatus } from "./schema";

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

/** Whether one more idea may be ticked: up to three, and never one that breaks a rule. */
export function canTick(ticked: readonly ReelIdea[], idea: ReelIdea): boolean {
  return idea.breaks === null && ticked.length < REEL_LIMITS.ticked;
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

export function reelGroup(status: ReelStatus): ReelGroup {
  return status === "writing" || status === "drawing" ? "working" : "needs_you";
}

export function isReelLive(reel: { status: ReelStatus }): boolean {
  return reel.status === "writing" || reel.status === "drawing";
}
