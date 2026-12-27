import type { BeatLabel, OnScreen, Sound } from "@/lib/templates/schema";
import type { ClipModelId } from "./clip/models";

// A reel from a template (spec 2026-12-22-template-reels-ideas-boards-design.md). An idea is a
// concept's shots written for one product from one angle; a reel is one ticked idea with its
// script and its rough board.

/** One answer of the angle: the detail it answers, and the product's own answer. */
export type AngleAnswer = { key: string; name: string; value: string };
/** One shot of an idea. `label`, `job`, `begins`, `camera` and `light` are the concept's, never rewritten. */
export type IdeaShot = { label: BeatLabel; job: string; begins: string; camera: string; light: string;
  happens: string; framing: string; movement: string; product: string };
/** `premise` is the idea's story in one sentence ("but … so …", D720); empty on an idea written before it.
 *  `breaks` is the category rule this idea can't follow, in the rule's own words: shown as a warning, never a block (D717). */
export type ReelIdea = { id: string; title: string; premise: string; angle: AngleAnswer[]; place: string;
  story: string | null; breaks: string | null; shots: IdeaShot[] };
/** A shot's words once its script is written. `seconds` is 0 until then. */
export type ShotText = IdeaShot & { seconds: number; sound: string; line: string; speaker: string };
/** "label" is never editable. */
export type ShotTextKey = keyof ShotText;
export type SketchStatus = "none" | "drawing" | "ready" | "failed";
export type ReelShot = { id: string; position: number; text: ShotText;
  sketch: { status: SketchStatus; url: string | null; error: string | null } };
export type ReelStatus = "writing" | "drawing" | "ready" | "failed";
export type ClipStatus = "making" | "ready" | "failed";
export type ClipShape = "9:16" | "16:9";
/** The reel's own picture of the person on screen (D715), and the description it was made from. It
 *  is one more picture the reel is drawn and made from; it is not one of the brand's avatars. */
export type ReelPerson = { url: string; description: string };
/** Who is on screen: one of the brand's avatars, or a picture used for this reel only (the reel's
 *  own person, one of the product's pictures, or an upload). */
export type ClipAvatar = { kind: "avatar"; avatarId: string; url: string } | { kind: "picture"; url: string };
/** What a clip was made from, kept under `clip` in the run's inputs_snapshot and so in the version's inputs_used. */
export type ClipRecord = { shape: ClipShape; seconds: number; avatar: ClipAvatar | null; skipped: string[]; pictures: string[]; shots: ShotText[] };
/** What Make it sends (POST …/reels/:reelId/clip). The avatar is named, never trusted: the server
 *  reads a brand avatar's front itself and checks a picture is this reel's or this brand's. */
export type MakeClipBody = { modelId: ClipModelId; shape: ClipShape;
  avatar: { kind: "avatar"; avatarId: string } | { kind: "picture"; url: string } | null; skipped: string[] };
/** `id` is the version's id when ready, the run's id when making or failed.
 *  `version` counts the reel's ready clips from 1, oldest first; null unless ready. */
export type ReelClip = { id: string; status: ClipStatus; error: string | null; modelId: string; shape: ClipShape;
  seconds: number; videoUrl: string | null; avatar: ClipAvatar | null; skipped: string[]; version: number | null; createdAt: string };
/** `credits` is what the reel has really been charged so far, after refunds. */
export type Reel = { id: string; clientId: string; batchId: string; productId: string; productName: string;
  conceptName: string;
  /** The concept's own example clip, to compare the reel's clip with; null when it has none or the concept is gone. */
  conceptClipUrl: string | null;
  onScreen: OnScreen; sound: Sound; title: string; angle: AngleAnswer[]; place: string;
  story: string | null; premise: string; status: ReelStatus; error: string | null; shots: ReelShot[]; credits: number;
  /** How many pictures its sketches are drawn from, the reel's person among them: what a sketch
   *  costs depends on it. */
  pictureCount: number;
  /** The ready clips oldest first, then the one being made or failed, if any. */
  clips: ReelClip[];
  /** The product's pictures as they were at Next. */
  pictures: string[];
  /** The reel's own picture of its person; null when it has none (nobody on screen, or not made yet). */
  person: ReelPerson | null };
/** A reel as a line of the Reels list. */
export type ReelRow = { id: string; batchId: string; clientId: string; clientName: string; clientSlug: string;
  title: string; productName: string; conceptName: string; status: ReelStatus; error: string | null;
  credits: number; startedBy: string; mine: boolean; createdAt: string;
  /** The state of its newest video run; null when it has none. */
  clip: ClipStatus | null };
export type ReelGroup = "needs_you" | "working" | "done";
/** A ticked idea, named by the job that wrote it: the server reads its words back, never the browser's. */
export type IdeaPick = { jobId: string; ideaId: string };
