import type { BeatLabel, OnScreen, Sound } from "@/lib/templates/schema";
import type { ClipModelId } from "./clip/models";
import type { SheetMiss } from "./constants";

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
export type ClipRecord = { shape: ClipShape;
  /** The resolution it was made at; absent on a clip made before it was kept (D737). */
  resolution?: string;
  seconds: number; avatar: ClipAvatar | null; skipped: string[]; pictures: string[]; shots: ShotText[] };
/** What Make it sends (POST …/reels/:reelId/clip). The avatar is named, never trusted: the server
 *  reads a brand avatar's front itself and checks a picture is this reel's or this brand's. */
export type MakeClipBody = { modelId: ClipModelId; shape: ClipShape;
  /** One of the model's own resolutions; left out, the clip is made at 1080p (D737). */
  resolution?: string;
  avatar: { kind: "avatar"; avatarId: string } | { kind: "picture"; url: string } | null; skipped: string[] };
/** One word heard in a clip, with when it starts and ends, in seconds. */
export type HeardWord = { text: string; start: number; end: number };
/** A clip's finish (D723): captions, and later transitions and an end card, laid over the made clip. */
export type FinishStatus = "working" | "done" | "failed";
export type FinishStepKey = "listen" | "check" | "stress" | "place" | "transitions" | "end" | "render";
/** Something found in one frame of a clip (D738): a face, the product's label or the product. Pixels of a 1080 x 1920 frame. */
export type LookBox = { kind: "face" | "label" | "product"; x: number; y: number; w: number; h: number };
/** What was found in a clip: where it cuts (seconds), and what is in a frame taken every half second. */
export type ClipLook = { cuts: number[]; frames: Array<{ t: number; found: LookBox[] }> };
/** How a reel's captions look (D734). "none": no captions, the clip plays as it was made. */
export type CaptionStyle = "none" | "highlight" | "karaoke" | "slam" | "editorial";
/** How a reel is finished: kept on the reel, and on each finish as what it was made with. */
export type FinishSettings = { captionStyle: CaptionStyle; transitions: TransitionKind[]; endCard: EndCardKind; useName: boolean };
/** How a reel ends (D742). "none": no end card. "over": over the last shot. "card" and "full": after the clip. */
export type EndCardKind = "none" | "over" | "card" | "full";
/** The words of a reel's end card, written once for the reel and kept on it. An empty one is left off. */
export type EndWords = { line: string; button: string; where: string };
/** What a finished file's end card was made with. "off": the look was None. "waiting": the brand had no
 *  logo. "no-words": the words could not be written. "failed": the end card itself could not be made. `unusable`: the brand has a logo that could not be
 *  used, so its name was drawn in the logo's place. */
export type EndMade =
  | { state: "made"; words: EndWords; mark: "logo" | "name"; unusable?: true }
  | { state: "waiting" } | { state: "no-words" } | { state: "off" } | { state: "failed" };
/** What plays over a cut (D739). */
export type TransitionKind = "flash" | "leak" | "zoom" | "whip" | "dip";
/** A clip's cuts and what a model ranked for them, kept on its finish (D739). `cuts`: seconds. `shots`: how many
 *  shots the script the clip was made from has. `ranked`: per cut, best first; an empty list is a plain cut; null
 *  is not asked yet. `order`: cut indexes, most important first. */
export type ClipTransitions = { cuts: number[]; shots: number; ranked: TransitionKind[][] | null; order: number[] };
/** What the check found in a finished reel's captions, for a person to approve changing (D732).
 *  `text` is the line a person reads. */
export type FinishFault = { key: "not-in-script"; text: string };
/** What is only said under the clip: a caption too quick to read, the words that were taken out, or
 *  a word too long for the frame even at the smallest size (D734), or a shot with no clear place
 *  for captions, where they were left off (D738). */
export type FinishNote = { key: "too-brief" | "taken-out" | "too-wide" | "no-place" | "transitions" | "no-voice" | "end-card"; text: string };
/** One line of the finish's work. `result` is null while that step runs. */
export type FinishStep = { key: FinishStepKey; result: string | null };
/** `url` is the finished file; null while it is made, and when nothing was laid over the clip.
 *  `noVoice`: done with nothing laid over, because no voice was heard. `faults`: what the captions
 *  say that the script does not, until a person has them taken out. `notes`: only said.
 *  `madeWith`: the settings the finished reel was made with; null for one made before caption
 *  styles, and until a first finish is done. With the style None there is no file and no captions. */
export type ClipFinish = {
  status: FinishStatus; url: string | null; steps: FinishStep[]; error: string | null; noVoice: boolean;
  faults: FinishFault[]; notes: FinishNote[]; madeWith: FinishSettings | null;
  /** What the finished file's end card was made with; null until it is done, and for one finished before end cards. */
  end: EndMade | null;
  /** A finished reel whose clip has cuts that no transitions were ever chosen for (D740): it was
   *  finished before the cuts were ranked, or the request for them failed. Finish again chooses them. */
  owesTransitions?: boolean;
};
/** What a clip's video model was sent, as kept with the clip when it was made (D735): never rebuilt
 *  from the board. `pictures` are the addresses handed to the video step, in order (an avif's jpg
 *  copy included). A model's own resizing after that (provider-images.ts) is not kept, and a photo's
 *  orientation tag goes as it is. `avatarAt` is where the avatar's picture sits among them, or null. */
export type ClipSent = { prompt: string; pictures: string[]; avatarAt: number | null;
  /** Who wrote `prompt`; null for a clip whose prompt was never rewritten (Happy Wan, a test clip, one made before D744). */
  writer: ClipWriter | null;
  /** Where the storyboard is among `pictures` (always 0), or null when none was sent. */
  sheetAt: number | null;
  /** Why no storyboard was sent; null when one was, and on a clip made before D745. */
  sheetMiss: SheetMiss | null };

/** Whether a clip's storyboard sheet was sent, and why not (D745): kept under `sheet` in a run's
 *  inputs_snapshot, and so in a version's inputs_used. */
export type ClipSheetRecord = { sent: true } | { sent: false; miss: SheetMiss };
/** A step of making a Seedance clip (D744), in order. `result` is null while it is being done. */
export type ClipStepKey = "prompt" | "clip";
export type ClipStep = { key: ClipStepKey; result: string | null };
/** Who wrote the prompt that was sent: the rewrite, or the app's own after a rewrite that was not used. */
export type ClipWriter = "rewrite" | "own";
/** Kept under `rewrite` in a run's inputs_snapshot (and so in the version's inputs_used). Never sent to the browser. */
export type ClipRewriteRecord = { model: string; skill: string; outcome: "used" | "refused" | "failed"; reason: string | null;
  builderPrompt: string; seconds: number; usage: Record<string, unknown> | null };
/** `id` is the version's id when ready, the run's id when making or failed.
 *  `version` counts the reel's ready clips from 1, oldest first; null unless ready. */
export type ReelClip = { id: string; status: ClipStatus; error: string | null; modelId: string; shape: ClipShape;
  seconds: number; videoUrl: string | null; avatar: ClipAvatar | null; skipped: string[]; version: number | null; createdAt: string;
  /** The finish of a ready clip; null when it has none (a wide clip, one made before finishing existed) and for a clip being made or failed. */
  finish: ClipFinish | null;
  /** What it was sent; null when nothing was kept with it. */
  sent: ClipSent | null;
  /** The steps of a clip being made, as far as they have got (D744); empty for a ready or failed clip, and for one that keeps none. */
  steps: ClipStep[];
  /** The resolution it was made at ("1080p"); null when it was not kept with the clip. */
  resolution: string | null };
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
  person: ReelPerson | null;
  /** How the reel is finished: what a person last chose, or the default. The finished file may still
   *  have an earlier look: each clip's finish says what it was made with. */
  finishSettings: FinishSettings;
  /** The end card's words; null until they are written. */
  endWords: EndWords | null;
  /** The brand as the end card needs it: its name, and whether it has a logo. */
  brand: { name: string; hasLogo: boolean } };
/** A reel as a line of the Reels list. */
export type ReelRow = { id: string; batchId: string; clientId: string; clientName: string; clientSlug: string;
  title: string; productName: string; conceptName: string; status: ReelStatus; error: string | null;
  credits: number; startedBy: string; mine: boolean; createdAt: string;
  /** The state of its newest video run; null when it has none. */
  clip: ClipStatus | null;
  /** The finish of its newest clip; null when that clip has none. */
  finish: FinishStatus | null;
  /** Its newest finish waits for the brand's logo, and its end card is not None. */
  waits: boolean };
export type ReelGroup = "needs_you" | "working" | "done";
/** A ticked idea, named by the job that wrote it: the server reads its words back, never the browser's. */
export type IdeaPick = { jobId: string; ideaId: string };
