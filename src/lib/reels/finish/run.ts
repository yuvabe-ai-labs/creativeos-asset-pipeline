import path from "node:path";
import type { ReelFinishRow } from "@/lib/db/types";
import type { RecordFor } from "@/lib/generations/record-for";
import { buildLines, chooseStressed, tooWide } from "../../../../public/reel-finish/captions.mjs";
import { lineRect, placeLines } from "../../../../public/reel-finish/place.mjs";
import { STYLE_RULES } from "../../../../public/reel-finish/styles.mjs";
import type { CaptionStyle, ClipLook, FinishFault, FinishNote, FinishSettings, FinishStep, HeardWord } from "../schema";
import { CHECK_CLEAN, CHECK_NO_SCRIPT, PLACE_NOT_LOOKED, checkFound, noteNoPlace, noteTakenOut, noteTooWide, placeResult, stressChosen } from "../constants";
import { checkCaptions, namesOf } from "./check";
import { FinalFinishFailure } from "./errors";
import { fileFaults, type Measured } from "./render";
import { readHeardWords, readLook, readStressed } from "./rows";
import { captionWords } from "./words";

// Finishing one clip (D723, D730, D732, D734): listen, spell the words as the script does, leave out
// the words the script does not have, choose the words to stress, find what is in the clip so the
// captions stay off faces and the product (D738), lay the captions over the clip in the reel's own
// style, check the file, keep it. Every outside thing it touches comes in as a dep,
// so the order and the rules are tested without a browser, a database, a speech service or a model.
// The clip itself is never changed.

export type FinishPayload = { reelId: string; clientId: string; versionId: string; clipUrl: string; token: string };

export type FinishDeps = {
  /** The finish's row, for this run's token. Null when it is gone or a newer run holds it. */
  getFinish: (versionId: string, token: string) => Promise<ReelFinishRow | null>;
  saveWords: (versionId: string, token: string, words: HeardWord[]) => Promise<void>;
  setSteps: (versionId: string, token: string, steps: FinishStep[]) => Promise<void>;
  /** `output` null: nothing was laid over the clip. `faults` is always empty now: what was found is left out. */
  complete: (versionId: string, token: string, output: string | null, found: { notes: FinishNote[]; faults: FinishFault[] }, madeWith: FinishSettings) => Promise<void>;
  /** How the reel is finished now: read when the run starts, never from its payload. */
  getSettings: (reelId: string) => Promise<FinishSettings>;
  getProductName: (reelId: string) => Promise<string>;
  /** Asks a model to rank the caption words to stress. Throws when the call fails. */
  rank: (args: { words: HeardWord[]; lines: string[]; product: string; recordFor?: RecordFor }) => Promise<number[]>;
  /** Keeps the ranking, so no later finish of this clip asks again. */
  saveStressed: (versionId: string, token: string, stressed: number[]) => Promise<void>;
  /** The spoken lines of the script the clip was made from, in shot order; none for a clip kept without them. */
  getScript: (versionId: string) => Promise<string[]>;
  listen: (clipUrl: string) => Promise<HeardWord[]>;
  tmpDir: () => Promise<string>;
  download: (url: string, toFile: string) => Promise<void>;
  measure: (file: string) => Promise<Measured>;
  /** Finds the clip's cuts and where the product, its label and faces are. Throws when it cannot. */
  look: (args: { clipFile: string; dir: string; product: string; recordFor?: RecordFor }) => Promise<ClipLook>;
  /** Keeps what was found, so no later finish of this clip looks again. */
  saveLook: (versionId: string, token: string, look: ClipLook) => Promise<void>;
  /** Puts the page, its font, the clip and its variables in `dir`, ready to record. It moves the clip's file.
   *  `look` null: the clip could not be looked at, and the captions stay where they always sat. */
  buildPage: (dir: string, args: { clipFile: string; seconds: number; words: HeardWord[]; style: Exclude<CaptionStyle, "none">; stressed: number[]; look: ClipLook | null }) => Promise<void>;
  render: (args: { dir: string; out: string }) => Promise<{ ok: boolean; seconds: number; tail: string }>;
  /** Stores the finished file and returns its address. */
  upload: (file: string) => Promise<string>;
  cleanUp: (dir: string) => Promise<void>;
  log: (message: string, data?: Record<string, unknown>) => void;
};

/** How many times the heard words are saved before giving up. */
const SAVE_TRIES = 3;

/** Listening has been paid for by now, so the words must not be lost to a retry that would listen
 *  again (rule 12): the save is tried again in place, and if it never lands the finish fails for good. */
async function keepWords(deps: FinishDeps, versionId: string, token: string, words: HeardWord[]): Promise<void> {
  let last: unknown;
  for (let i = 0; i < SAVE_TRIES; i++) {
    try {
      return await deps.saveWords(versionId, token, words);
    } catch (e) {
      last = e;
    }
  }
  throw new FinalFinishFailure(`the heard words could not be saved: ${last instanceof Error ? last.message : String(last)}`);
}

const heardLine = (count: number) => (count === 0 ? "No voice heard" : `${count} ${count === 1 ? "word" : "words"} heard`);

/** The clip's ranking of words to stress: the one kept on the finish, or asked for now and kept.
 *  A ranking that fails, or that cannot be kept, never fails the finish: it goes on, and a failed
 *  ranking is not kept, so the next finish asks again. */
async function rankedFor(payload: FinishPayload, deps: FinishDeps, row: ReelFinishRow, shown: HeardWord[], script: string[]): Promise<number[]> {
  const kept = readStressed(row.stressed);
  if (kept) return kept;
  let ranked: number[];
  try {
    ranked = await deps.rank({ words: shown, lines: script, product: await deps.getProductName(payload.reelId), recordFor: { orgId: row.org_id, clientId: payload.clientId } });
  } catch (e) {
    deps.log("[reel-finish] the ranking of words to stress failed; finishing with none", { versionId: payload.versionId, error: e instanceof Error ? e.message : String(e) });
    return [];
  }
  await deps.saveStressed(payload.versionId, payload.token, ranked).catch((e) =>
    deps.log("[reel-finish] the ranking could not be kept; the next finish asks again", { versionId: payload.versionId, error: e instanceof Error ? e.message : String(e) }));
  return ranked;
}

/** What was found in the clip: the look kept on the finish, or found now and kept. Like the
 *  ranking, a look that fails, or that cannot be kept, never fails the finish: it goes on with the
 *  captions where they always sat (null), and a failed look is not kept, so the next finish looks again. */
async function lookFor(payload: FinishPayload, deps: FinishDeps, row: ReelFinishRow, clipFile: string, dir: string): Promise<ClipLook | null> {
  const kept = readLook(row.look);
  if (kept) return kept;
  const failed = (e: unknown) => ({ versionId: payload.versionId, error: e instanceof Error ? e.message : String(e) });
  let look: ClipLook;
  try {
    look = await deps.look({ clipFile, dir, product: await deps.getProductName(payload.reelId), recordFor: { orgId: row.org_id, clientId: payload.clientId } });
  } catch (e) {
    deps.log("[reel-finish] the look at the clip failed; finishing with the captions where they are", failed(e));
    return null;
  }
  await deps.saveLook(payload.versionId, payload.token, look).catch((e) =>
    deps.log("[reel-finish] the look could not be kept; the next finish looks again", failed(e)));
  return look;
}

/** "replaced": a newer run holds this clip's finish, and this one did nothing. Throws when the
 *  finish could not be made; the caller decides whether it is tried again. */
export async function runReelFinish(payload: FinishPayload, deps: FinishDeps): Promise<"done" | "no-voice" | "replaced"> {
  const { versionId, token, clipUrl } = payload;
  const [row, settings] = await Promise.all([deps.getFinish(versionId, token), deps.getSettings(payload.reelId)]);
  if (!row) return "replaced";
  const style = settings.captionStyle;
  if (style === "none") {
    // Captions off: the clip plays as it was made. Nothing is listened to, asked or made.
    await deps.complete(versionId, token, null, { notes: [], faults: [] }, settings);
    return "done";
  }

  // Listening is paid for: words kept by an earlier attempt are used, never asked for again.
  let words = readHeardWords(row.words);
  if (words === null) {
    await deps.setSteps(versionId, token, [{ key: "listen", result: null }]);
    words = await deps.listen(clipUrl);
    await keepWords(deps, versionId, token, words);
  }
  const listened: FinishStep = { key: "listen", result: heardLine(words.length) };
  if (words.length === 0) {
    await deps.setSteps(versionId, token, [listened]);
    await deps.complete(versionId, token, null, { notes: [], faults: [] }, settings);
    return "no-voice";
  }

  await deps.setSteps(versionId, token, [listened, { key: "check", result: null }]);
  const dir = await deps.tmpDir();
  try {
    const clipFile = path.join(dir, "clip.mp4");
    await deps.download(clipUrl, clipFile);
    const clip = await deps.measure(clipFile);

    // The words as drawn: spelt as the script the clip was made from spells them, without the words
    // it does not have. What was left out is said: while it works, and under the reel.
    const script = await deps.getScript(versionId);
    const { shown, leftOut } = captionWords(words, script, clip.seconds);
    const rules = STYLE_RULES[style];
    const checked: FinishStep = { key: "check", result: script.length === 0 ? CHECK_NO_SCRIPT : leftOut.length > 0 ? checkFound(leftOut) : CHECK_CLEAN };
    // Slam shows one word at a time by design, so a brief line is not a fault of this clip.
    const found = style === "slam" ? { notes: [] } : checkCaptions({ words: shown, clipSeconds: clip.seconds, limits: rules });
    const notes: FinishNote[] = leftOut.length > 0 ? [...found.notes, { key: "taken-out", text: noteTakenOut(leftOut) }] : found.notes;
    if (shown.length === 0) {
      // Every word was left out: there is nothing to lay over the clip.
      await deps.setSteps(versionId, token, [listened, checked]);
      await deps.complete(versionId, token, null, { notes, faults: [] }, settings);
      return "no-voice";
    }

    // A model ranks, code picks (D726): one a line of this style, never a joining word, one in five.
    await deps.setSteps(versionId, token, [listened, checked, { key: "stress", result: null }]);
    const ranked = await rankedFor(payload, deps, row, shown, script);
    const lines = buildLines(shown, clip.seconds, rules);
    const stressed = chooseStressed(ranked, lines, shown);
    const chosen: FinishStep = { key: "stress", result: stressChosen(stressed.length) };
    // A word still wider than the frame at the smallest size is drawn there, and said.
    const wide = shown.flatMap((w, i) => (tooWide(w.text, rules, stressed.includes(i)) ? [i] : []));
    if (wide.length > 0) notes.push({ key: "too-wide", text: noteTooWide(namesOf(shown, wide)) });

    // A model only finds (D726); the page decides where each shot's captions go, and the same
    // function is run here, on the same lines, to say what it will do. Before the page is built:
    // building it moves the clip's file.
    await deps.setSteps(versionId, token, [listened, checked, chosen, { key: "place", result: null }]);
    const look = await lookFor(payload, deps, row, clipFile, dir);
    const moves = look ? placeLines({ lines, rects: lines.map((l) => lineRect(l, shown, rules, stressed)), look, clipSeconds: clip.seconds }) : null;
    const placed: FinishStep = { key: "place", result: moves ? placeResult(moves.moved, moves.shots, moves.off) : PLACE_NOT_LOOKED };
    if (moves && moves.off > 0) notes.push({ key: "no-place", text: noteNoPlace(moves.off) });

    await deps.setSteps(versionId, token, [listened, checked, chosen, placed, { key: "render", result: null }]);
    await deps.buildPage(dir, { clipFile, seconds: clip.seconds, words: shown, style, stressed, look });
    const out = path.join(dir, "finished.mp4");
    const render = await deps.render({ dir, out });
    if (!render.ok) throw new Error(`the render failed after ${render.seconds.toFixed(0)} s: ${render.tail.slice(-2000)}`);
    const made = await deps.measure(out);
    const wrong = fileFaults(made, clip.seconds);
    if (wrong.length > 0) throw new Error(`the finished file is wrong: ${wrong.join("; ")}`);
    deps.log("[reel-finish] rendered", { versionId, style, renderSeconds: render.seconds, clipSeconds: clip.seconds, finishedSeconds: made.seconds, tail: render.tail.slice(-600) });
    const url = await deps.upload(out);
    await deps.setSteps(versionId, token, [listened, checked, chosen, placed, { key: "render", result: "Done" }]);
    await deps.complete(versionId, token, url, { notes, faults: [] }, settings);
    return "done";
  } finally {
    await deps.cleanUp(dir).catch(() => {});
  }
}
