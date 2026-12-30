import path from "node:path";
import type { ReelFinishRow } from "@/lib/db/types";
import type { FinishStep, HeardWord } from "../schema";
import { FinalFinishFailure } from "./errors";
import { fileFaults, type Measured } from "./render";
import { readHeardWords } from "./rows";

// Finishing one clip (D723, D730): listen, lay the captions over it, check the file, keep it. Every
// outside thing it touches comes in as a dep, so the order and the rules are tested without a
// browser, a database or a speech service. The clip itself is never changed.

export type FinishPayload = { reelId: string; clientId: string; versionId: string; clipUrl: string; token: string };

export type FinishDeps = {
  /** The finish's row, for this run's token. Null when it is gone or a newer run holds it. */
  getFinish: (versionId: string, token: string) => Promise<ReelFinishRow | null>;
  saveWords: (versionId: string, token: string, words: HeardWord[]) => Promise<void>;
  setSteps: (versionId: string, token: string, steps: FinishStep[]) => Promise<void>;
  complete: (versionId: string, token: string, output: string | null) => Promise<void>;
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
    await deps.complete(versionId, token, null);
    return "no-voice";
  }

  await deps.setSteps(versionId, token, [listened, { key: "render", result: null }]);
  const dir = await deps.tmpDir();
  try {
    const clipFile = path.join(dir, "clip.mp4");
    await deps.download(clipUrl, clipFile);
    const clip = await deps.measure(clipFile);
    await deps.buildPage(dir, { clipFile, seconds: clip.seconds, words });
    const out = path.join(dir, "finished.mp4");
    const render = await deps.render({ dir, out });
    if (!render.ok) throw new Error(`the render failed after ${render.seconds.toFixed(0)} s: ${render.tail.slice(-2000)}`);
    const made = await deps.measure(out);
    const faults = fileFaults(made, clip.seconds);
    if (faults.length > 0) throw new Error(`the finished file is wrong: ${faults.join("; ")}`);
    deps.log("[reel-finish] rendered", { versionId, renderSeconds: render.seconds, clipSeconds: clip.seconds, finishedSeconds: made.seconds, tail: render.tail.slice(-600) });
    const url = await deps.upload(out);
    await deps.setSteps(versionId, token, [listened, { key: "render", result: "Done" }]);
    await deps.complete(versionId, token, url);
    return "done";
  } finally {
    await deps.cleanUp(dir).catch(() => {});
  }
}
