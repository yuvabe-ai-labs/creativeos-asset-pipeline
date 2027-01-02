import { templatePath } from "@/lib/products/constants";
import type { CaptionStyle, ClipStatus, ClipStepKey, ClipWriter, EndCardKind, FinishStepKey, ReelRow, ReelStatus, ShotTextKey, TransitionKind } from "./schema";

// Limits, screen words and paths of a reel from a template (spec 2026-12-22 §4).

export const REEL_LIMITS = { ideas: 5, stories: 5, ticked: 3, perPage: 3, seconds: 20, storyChars: 300 } as const;
/** A rough sketch is always upright; its model is fixed (D700). */
export const REEL_SKETCH_ASPECT = "9:16";
/** How a picture run made as a reel's person is marked (D715): the reel's person is the newest one. */
export const REEL_PERSON_SLOT = "reel-person";
export const SKETCH_RUNNING_TIMEOUT_MS = 600_000;
export const SKETCH_TIMED_OUT = "This sketch took too long. Try again.";
/** The board task's own limit (Cyril, 2026-12-22): a reel written or drawn for longer has stopped. */
export const REEL_STUCK_MS = 15 * 60 * 1000;
export const REEL_STOPPED = "This reel stopped. Try again.";
export const REEL_STATE_LABEL: Record<ReelStatus, string> =
  { writing: "Drawing the board", drawing: "Drawing the board", ready: "Check the board", failed: "Needs a fix" };
/** A reel whose clip is made and is being finished (D728). */
export const FINISH_STATE_LABEL = "Finishing the reel";
export const CLIP_STATE_LABEL: Record<ClipStatus, string> = { making: "Making the clip", ready: "Clip made", failed: "Needs a fix" };
/** A finished reel whose end card waits for the brand's logo (D742). */
export const NEEDS_LOGO_LABEL = "Needs a logo";

/** A reel's state in the Reels list: its clip's once the board is ready and it has one, else its board's
 *  (a failed board's own error when it has one). */
export function reelRowLabel(row: Pick<ReelRow, "status" | "clip" | "error"> & { finish?: ReelRow["finish"]; waits?: boolean }): string {
  // Its newest clip's finish, while that clip is ready (D728). A finished reel reads as the list
  // always read a made clip, and a failed finish as any other fix: only "being finished" is new.
  if (row.status === "ready" && row.clip === "ready" && row.finish === "working") return FINISH_STATE_LABEL;
  if (row.status === "ready" && row.clip === "ready" && row.finish === "failed") return CLIP_STATE_LABEL.failed;
  if (row.status === "ready" && row.clip === "ready" && row.waits) return NEEDS_LOGO_LABEL;
  if (row.status === "ready" && row.clip) return CLIP_STATE_LABEL[row.clip];
  if (row.status === "failed") return row.error ?? REEL_STATE_LABEL.failed;
  return REEL_STATE_LABEL[row.status];
}

export const ideasPath = (slug: string, productId: string) => `${templatePath(slug, productId)}/ideas`;
export const reelsPath = (slug: string, batchId: string, reelId?: string) =>
  `/clients/${slug}/scripts/template/reels/${batchId}${reelId ? `#reel-${reelId}` : ""}`;
/** Writing ideas for a product and a concept (D701): its own kind of background job. */
export const REEL_IDEAS_JOB_KIND = "template-reel-ideas";
/** The lines of writing ideas, in order. */
export const IDEAS_STEPS = [
  { now: "Reading the concept and the product…", done: "Read the concept and the product" },
  { now: "Writing ideas…", done: "Ideas written" },
] as const;
export const IDEAS_FAILED = "Could not write ideas. Try again.";
/** The product has no answer for a detail every idea needs. */
export const IDEAS_NO_ROOM = (detail: string) => `Add more answers to "${detail}" on the product to get ideas.`;

/** Writing one reel's script and drawing its sketches (D701): one background task per reel. */
export const REEL_BOARD_TASK = "template-reel-board";
export const SCRIPT_FAILED = "Could not write this reel. Try again.";
export const SKETCHES_FAILED = "Some sketches could not be drawn.";
export const BOARD_NOT_STARTED = "Could not start this board. Try again.";
export const REEL_BUSY = "This board is still being drawn.";

/** The words of a shot a person may change on its board. Its label and its job are the concept's,
 *  and its seconds are a number checked on their own. */
export const SHOT_TEXT_KEYS = ["happens", "framing", "movement", "product", "begins", "camera", "light", "sound", "line", "speaker"] as const satisfies readonly ShotTextKey[];
export const SHOT_TEXT_MAX = 600;
/** A word can't be changed while the script is written: the script would be laid over it. */
/** A note written beside Redraw (D703): what should change in the shot before it is drawn again. */
export const NOTE_MAX = 400;
export const NOTE_NOT_FOLLOWED = "That change can't be made to this shot.";
export const NOTE_FAILED = "Could not change this shot. Try again.";
export const REEL_WRITING = "This reel is still being written. Change it once the script is in.";

/** A reel's video clip (D711): its run counts as stopped after this long. The sweep refunds a reserved video at 50 minutes and runs every 15; this covers a run that never reserved. */
export const CLIP_STUCK_MS = 70 * 60 * 1000;
export const CLIP_STOPPED = "This clip stopped. Nothing was charged. Try again.";
export const CLIP_FAILED = "Could not make this clip. Nothing was charged. Try again.";
export const CLIP_PERSON_REFUSED = "Seedance refused a picture that shows a person. Nothing was charged. Untick that picture on the board, or try again.";
/** D749 — the video model refused the storyboard sheet: said on the failed clip, and the next press goes without it. */
export const CLIP_SHEET_REFUSED = "The video model refused the storyboard. Nothing was charged. Try again, and this clip is made without it.";
export const CLIP_BUSY = "This reel's clip is still being made.";

/** Adding, removing and moving shots on a ready board (D721). */
export const BOARD_NOT_READY = "Wait until this board is ready.";
export const SHOT_LAST = "A reel keeps at least one shot.";
export const SHOTS_CHANGED = "The shots have changed. Look again.";
export const SHOT_ADD_FAILED = "Could not add this shot. Try again.";
export const FLOW_FAILED = "Could not rewrite the lines. Try again.";
/** The seconds a new shot may bring, and the seconds it gets when its note gives none. */
export const ADDED_SHOT_SECONDS = { min: 1, max: 5, fallback: 2 } as const;

/** Finishing a reel's clip (D723, D730): one background task per clip. */
export const REEL_FINISH_TASK = "template-reel-finish";
/** The lines of a finish, in order: what it says while a step runs, and once it is done. */
export const FINISH_STEP_LABEL: Record<FinishStepKey, { now: string; done: string }> = {
  listen: { now: "Listening to the clip…", done: "Listened to the clip" },
  check: { now: "Checking the captions against the script…", done: "Checked against the script" },
  stress: { now: "Choosing words to stress…", done: "Words to stress chosen" },
  place: { now: "Keeping captions off the product and faces…", done: "Captions placed" },
  transitions: { now: "Choosing transitions…", done: "Transitions chosen" },
  end: { now: "Writing the end card…", done: "End card" },
  render: { now: "Making the finished reel…", done: "Finished reel made" },
};
export const FINISH_STEP_KEYS = ["listen", "check", "stress", "place", "transitions", "end", "render"] as const satisfies readonly FinishStepKey[];
export const FINISH_FAILED = "This reel could not be finished. Try again.";
export const FINISH_NO_VOICE = "This clip has no voice, so there are no captions.";
/** Said under a reel finished in the style None: the clip plays as it was made. */
export const FINISH_STYLE_NONE = "Captions are off for this reel.";
export const FINISH_WIDE = "Captions and an end card are for upright clips for now.";
export const FINISH_BUSY = "This reel is still being finished.";
export const FINISH_DONE = "This reel is already finished.";
/** Finish again was pressed on a reel whose finished file already has the reel's settings. */
/** A finished reel that could not be made again: it is put back as it was, and this is said above Finish again. */
export const FINISH_AGAIN_FAILED = "This reel could not be finished again. It still has the last look.";
/** The first line while a finished reel is made again: the clip is not listened to twice. */
export const FINISH_AGAIN_STARTING = "Finishing the reel again…";
/** The line over Finish again: a setting or a word was changed since the reel was finished. */
export const FINISH_CHANGED = "You changed the settings. The finished reel still has the last look.";
/** The same place, when nothing was changed and only the end card differs (provisional wording). */
export const endHasLogo = (brand: string) => `${brand} has a logo now. Finish again to put it on the end card.`;
export const END_MISSING = "This reel has no end card yet. Finish again to add it.";
/** Over Finish again on a finished reel whose transitions were never chosen (D740). */
export const FINISH_OWES_TRANSITIONS = "This reel's transitions are not chosen yet.";
export const FINISH_SAME = "This reel already has this look.";
export const FINISH_PREVIEW_FAILED = "Could not load the preview. Try again.";
export const FINISH_SETTINGS_FAILED = "Could not save the setting. Try again.";
/** What a person can press under a reel's newest clip: Try again after a finish that failed, and
 *  Finish again after its settings changed (D734). */
export const FINISH_ACTIONS = ["retry", "again"] as const;
export type FinishAction = (typeof FINISH_ACTIONS)[number];
/** The check (D732). A caption on screen for less than this is noted; seconds. */
export const TOO_BRIEF_SECONDS = 0.35;
/** How many words that are not in the script are named before the rest are counted. */
export const FAULT_WORDS_SHOWN = 3;
/** `"um"` · `"um" and "honestly"` · `"a", "b", "c" and 2 more words`. */
function namedWords(words: readonly string[]): string {
  const shown = words.slice(0, FAULT_WORDS_SHOWN).map((w) => `"${w}"`);
  const more = words.length - shown.length;
  if (more > 0) return `${shown.join(", ")} and ${more} more ${more === 1 ? "word" : "words"}`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}` : shown[0] ?? "";
}
/** The check's line while the reel is finished: what it found, and that it is being removed. */
export const checkFound = (words: readonly string[]) => `Found ${namedWords(words)}, not in the script. Removing ${words.length === 1 ? "it" : "them"}.`;
export const CHECK_CLEAN = "Every word is in the script";
export const CHECK_NO_SCRIPT = "No script kept with this clip";
/** Said under the finished reel: the words the app left out by itself. */
export const noteTakenOut = (words: readonly string[]) =>
  `${namedWords(words)} ${words.length === 1 ? "was" : "were"} left out of the captions, because ${words.length === 1 ? "it is" : "they are"} not in the script.`;
export const noteTooBrief = (count: number) =>
  count === 1 ? "One caption is on screen too briefly to read." : `${count} captions are on screen too briefly to read.`;
/** The stress step's result: how many words code picked from the ranking. */
export const stressChosen = (count: number) => (count === 0 ? "None chosen" : `${count} chosen`);
/** Said under the finished reel: a word still wider than the frame at the smallest size it may be drawn at. */
export const noteTooWide = (words: readonly string[]) =>
  `${namedWords(words)} ${words.length === 1 ? "is" : "are"} too long for the frame, so ${words.length === 1 ? "it is" : "they are"} drawn at the smallest caption size.`;
const shotsOf = (count: number) => `${count} ${count === 1 ? "shot" : "shots"}`;
/** The place step's result (D738): in how many of the clip's shots the captions were moved, and in
 *  how many they were left off because nowhere was clear. */
export function placeResult(moved: number, shots: number, off: number): string {
  if (moved === 0 && off === 0) return "Nothing in the way";
  if (moved === 0) return `Left off in ${off} of ${shotsOf(shots)}`;
  return `Moved in ${moved} of ${shotsOf(shots)}${off > 0 ? `, left off in ${off}` : ""}`;
}
/** The place step's result when the clip could not be looked at: the reel is finished anyway. */
export const PLACE_NOT_LOOKED = "Could not look at the clip, so captions stay where they are";
/** Said under the finished reel: shots whose captions were left off, because nowhere was clear. */
export const noteNoPlace = (shots: number) => `In ${shotsOf(shots)} there was no clear place for captions, so they were left off.`;
/** The transitions, in the order of their tiles, and the four a reel starts with (D739). */
export const TRANSITIONS = ["flash", "leak", "zoom", "whip", "dip"] as const satisfies readonly TransitionKind[];
export const TRANSITION_LABEL: Record<TransitionKind, string> =
  { flash: "Flash", leak: "Light leak", zoom: "Zoom", whip: "Whip", dip: "Dip to dark" };
export const DEFAULT_TRANSITIONS: TransitionKind[] = ["flash", "leak", "zoom", "dip"];
/** Why a clip's cuts got the transitions they did (or none): said under the clip. */
export type TransitionWhy = "ok" | "no-cuts" | "none-allowed" | "not-ranked";
/** The transitions step's result line. */
export function transitionsResult(used: number, cuts: number, why: TransitionWhy): string {
  if (why === "no-cuts") return "The clip has no cuts";
  if (why === "not-ranked") return "Could not choose transitions, so every cut is plain";
  if (used === 0) return "Plain cuts only";
  return `On ${used} of ${cuts} ${cuts === 1 ? "cut" : "cuts"}`;
}
const TRANSITION_NAME: Record<TransitionKind, string> =
  { flash: "a flash", leak: "a light leak", zoom: "a zoom", whip: "a whip", dip: "a dip to dark" };
const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
const cutName = (index: number) => (index < ORDINALS.length ? `the ${ORDINALS[index]} cut` : `cut ${index + 1}`);
/** Said under the finished reel: which cut got which transition. Null when none was allowed to be used. */
export function transitionsNote(perCut: Array<TransitionKind | null>, why: TransitionWhy): string | null {
  if (why === "none-allowed") return null;
  const used = perCut.flatMap((kind, i) => (kind ? [`${TRANSITION_NAME[kind]} on ${cutName(i)}`] : []));
  if (used.length === 0) return "In this reel: plain cuts only.";
  return `In this reel: ${used.join(", ")}.`;
}
/** The end card's looks, in the order of their tiles (D742). */
export const END_CARDS = ["none", "over", "card", "full"] as const satisfies readonly EndCardKind[];
export const END_CARD_LABEL: Record<EndCardKind, string> =
  { none: "None", over: "On the last shot", card: "Card, after the clip", full: "Full page, after the clip" };
export const DEFAULT_END_CARD: EndCardKind = "over";
export const END_WORDS_FAILED = "Could not save the end card's words. Try again.";
/** Said under a finished reel whose brand has no logo yet. */
export const endWaiting = (brand: string) => `No end card yet: it is waiting for ${brand}'s logo.`;
export const END_NO_WORDS = "The end card's words could not be written, so this reel has no end card. Type them below, then finish again.";
/** Said when what the end card needs could not be read, or the reel could not be made with it. */
export const END_NOT_MADE = "The end card could not be made this time. Finish again to add it.";
/** Said when the words drawn are not on the reel: every save of them failed. */
export const END_WORDS_NOT_KEPT = "The end card's words could not be saved. Finish again to write them again.";
export const END_LOGO_UNUSABLE = "The logo could not be used, so the end card shows the brand's name.";
/** The end step's result lines. */
export const END_STEP_READY = "End card ready";
export const END_STEP_WAITING = "Waiting for the logo";
export const END_STEP_NO_WORDS = "Could not write the end card's words";
export const END_STEP_NOT_MADE = "Could not make the end card";
/** The caption styles, in the order of their tiles (D734). */
export const CAPTION_STYLES = ["none", "highlight", "karaoke", "slam", "editorial"] as const satisfies readonly CaptionStyle[];
export const CAPTION_STYLE_LABEL: Record<CaptionStyle, string> =
  { none: "None", highlight: "Highlight", karaoke: "Karaoke", slam: "Slam", editorial: "Editorial" };
/** What a new reel starts on, until the app makes its own first pick. */
export const DEFAULT_CAPTION_STYLE: CaptionStyle = "highlight";
/** A finish left working this long has stopped: two attempts of the task's 15 minutes, and a margin. */
export const FINISH_STUCK_MS = 35 * 60 * 1000;

// D744 — a Seedance clip's prompt is rewritten before the clip is made; each step is a line on the board.
/** The background task that rewrites the prompt, then starts the clip. */
export const CLIP_PROMPT_TASK = "template-reel-clip-prompt";
export const CLIP_STEP_LABEL: Record<ClipStepKey, { now: string; done: string }> = {
  prompt: { now: "Writing the prompt…", done: "Prompt written" },
  clip: { now: "Making the clip…", done: "Clip made" },
};
/** The prompt step's result, by who wrote the prompt that was sent. */
export const CLIP_PROMPT_RESULT: Record<ClipWriter, string> = {
  rewrite: "In Seedance's own form",
  own: "The rewrite could not be used, so the app's own prompt was sent",
};
/** The line above a clip's prompt in its drawer. */
export const CLIP_WRITER_LINE: Record<ClipWriter, string> = {
  rewrite: "Rewritten by GPT-6.3 Astra from the app's own prompt.",
  own: "The rewrite could not be used, so the app's own prompt was sent.",
};

// D745 — a reel's sketches go to the video model as one storyboard sheet.
/** The most shots one sheet holds. */
export const SHEET_MAX_PANELS = 15;
/** The longest Make it waits for the sheet before going on without it. */
export const SHEET_TIMEOUT_MS = 10_000;
export const SHEET_NOT_SENT = "The storyboard was not sent.";
/** Why no sheet went, said after the line above. */
export const SHEET_MISS = {
  missing: "A sketch is missing.",
  failed: "It could not be made.",
  tooMany: `The reel has more than ${SHEET_MAX_PANELS} shots.`,
  noRoom: "The model had no room for one more picture.",
  wide: "The sketches are upright and this clip is wide.",
  refused: "The video model refused it.",
  lastFailed: "The last clip failed with it, so this one was made without it.",
} as const;
export type SheetMiss = keyof typeof SHEET_MISS;
