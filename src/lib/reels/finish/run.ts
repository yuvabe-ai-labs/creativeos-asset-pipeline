import path from "node:path";
import type { ReelFinishRow } from "@/lib/db/types";
import type { FinishFault, FinishNote, FinishStep, HeardWord } from "../schema";
import { noteTakenOut } from "../constants";
import { checkCaptions, namesOf } from "./check";
import { FinalFinishFailure } from "./errors";
import { fileFaults, type Measured } from "./render";
import { readHeardWords } from "./rows";
import { spellFromScript } from "./spell";

// Finishing one clip (D723, D730, D732): listen, spell the words as the script does, check the
// captions, lay them over the clip, check the file, keep it. Every
// outside thing it touches comes in as a dep, so the order and the rules are tested without a
// browser, a database or a speech service. The clip itself is never changed.

export type FinishPayload = { reelId: string; clientId: string; versionId: string; clipUrl: string; token: string };

export type FinishDeps = {
  /** The finish's row, for this run's token. Null when it is gone or a newer run holds it. */
  getFinish: (versionId: string, token: string) => Promise<ReelFinishRow | null>;
  saveWords: (versionId: string, token: string, words: HeardWord[]) => Promise<void>;
  setSteps: (versionId: string, token: string, steps: FinishStep[]) => Promise<void>;
  /** `output` null: nothing was laid over the clip. `faults`: what a person may have taken out. */
  complete: (versionId: string, token: string, output: string | null, found: { notes: FinishNote[]; faults: FinishFault[] }) => Promise<void>;
  /** The spoken lines of the script the clip was made from, in shot order; none for a clip kept without them. */
  getScript: (versionId: string) => Promise<string[]>;
  listen: (clipUrl: string) => Promise<HeardWord[]>;
  tmpDir: () => Promise<string>;
  download: (url: string, toFile: string) => Promise<void>;
  measure: (file: string) => Promise<Measured>;
  /** Puts the page, its font, the clip and its variables in `dir`, ready to record. */
  buildPage: (dir: string, args: { clipFile: string; seconds: number; words: HeardWord[] }) => Promise<void>;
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

/** "replaced": a newer run holds this clip's finish, and this one did nothing. Throws when the
 *  finish could not be made; the caller decides whether it is tried again. */
export async function runReelFinish(payload: FinishPayload, deps: FinishDeps): Promise<"done" | "no-voice" | "replaced"> {
  const { versionId, token, clipUrl } = payload;
  const row = await deps.getFinish(versionId, token);
  if (!row) return "replaced";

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
    await deps.complete(versionId, token, null, { notes: [], faults: [] });
    return "no-voice";
  }

  await deps.setSteps(versionId, token, [listened, { key: "render", result: null }]);
  const dir = await deps.tmpDir();
  try {
    const clipFile = path.join(dir, "clip.mp4");
    await deps.download(clipUrl, clipFile);
    const clip = await deps.measure(clipFile);

    // A word timed after the clip's end can never be on screen.
    const heard = words.filter((w) => w.start < clip.seconds);
    // The script the clip was made from spells the names; then the check says what it found.
    const spelt = spellFromScript(heard, await deps.getScript(versionId));
    // Approved by a person (D732): the words that are not in the script are left out of the captions.
    const takenOut = row.trimmed ? namesOf(spelt.words, spelt.strangers) : [];
    const shown = row.trimmed ? spelt.words.filter((_, i) => !spelt.strangers.includes(i)) : spelt.words;
    const found = checkCaptions({ words: shown, strangers: row.trimmed ? [] : spelt.strangers, clipSeconds: clip.seconds });
    const notes: FinishNote[] = takenOut.length > 0 ? [...found.notes, { key: "taken-out", text: noteTakenOut(takenOut) }] : found.notes;
    if (shown.length === 0) {
      // Every word was taken out: there is nothing to lay over the clip.
      await deps.setSteps(versionId, token, [listened]);
      await deps.complete(versionId, token, null, { notes, faults: [] });
      return "no-voice";
    }
    await deps.buildPage(dir, { clipFile, seconds: clip.seconds, words: shown });
    const out = path.join(dir, "finished.mp4");
    const render = await deps.render({ dir, out });
    if (!render.ok) throw new Error(`the render failed after ${render.seconds.toFixed(0)} s: ${render.tail.slice(-2000)}`);
    const made = await deps.measure(out);
    const wrong = fileFaults(made, clip.seconds);
    if (wrong.length > 0) throw new Error(`the finished file is wrong: ${wrong.join("; ")}`);
    deps.log("[reel-finish] rendered", { versionId, renderSeconds: render.seconds, clipSeconds: clip.seconds, finishedSeconds: made.seconds, tail: render.tail.slice(-600) });
    const url = await deps.upload(out);
    await deps.setSteps(versionId, token, [listened, { key: "render", result: "Done" }]);
    await deps.complete(versionId, token, url, { notes, faults: found.faults });
    return "done";
  } finally {
    await deps.cleanUp(dir).catch(() => {});
  }
}
