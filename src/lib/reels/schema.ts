import type { BeatLabel, OnScreen, Sound } from "@/lib/templates/schema";

// A reel from a template (spec 2026-12-22-template-reels-ideas-boards-design.md). An idea is a
// concept's shots written for one product from one angle; a reel is one ticked idea with its
// script and its rough board.

/** One answer of the angle: the detail it answers, and the product's own answer. */
export type AngleAnswer = { key: string; name: string; value: string };
/** One shot of an idea. `label`, `job`, `begins`, `camera` and `light` are the concept's, never rewritten. */
export type IdeaShot = { label: BeatLabel; job: string; begins: string; camera: string; light: string;
  happens: string; framing: string; movement: string; product: string };
/** `breaks` is the category rule this idea can't follow, in the rule's own words; such an idea can't be ticked. */
export type ReelIdea = { id: string; title: string; angle: AngleAnswer[]; place: string;
  story: string | null; breaks: string | null; shots: IdeaShot[] };
/** A shot's words once its script is written. `seconds` is 0 until then. */
export type ShotText = IdeaShot & { seconds: number; sound: string; line: string; speaker: string };
/** "label" is never editable. */
export type ShotTextKey = keyof ShotText;
export type SketchStatus = "none" | "drawing" | "ready" | "failed";
export type ReelShot = { id: string; position: number; text: ShotText;
  sketch: { status: SketchStatus; url: string | null; error: string | null } };
export type ReelStatus = "writing" | "drawing" | "ready" | "failed";
/** `credits` is what the reel has really been charged so far, after refunds. */
export type Reel = { id: string; clientId: string; batchId: string; productId: string; productName: string;
  conceptName: string; onScreen: OnScreen; sound: Sound; title: string; angle: AngleAnswer[]; place: string;
  story: string | null; status: ReelStatus; error: string | null; shots: ReelShot[]; credits: number;
  /** How many product pictures its sketches are drawn from: what a sketch costs depends on it. */
  pictureCount: number };
/** A reel as a line of the Reels list. */
export type ReelRow = { id: string; batchId: string; clientId: string; clientName: string; clientSlug: string;
  title: string; productName: string; conceptName: string; status: ReelStatus; error: string | null;
  credits: number; startedBy: string; mine: boolean; createdAt: string };
export type ReelGroup = "needs_you" | "working" | "done";
/** A ticked idea, named by the job that wrote it: the server reads its words back, never the browser's. */
export type IdeaPick = { jobId: string; ideaId: string };
