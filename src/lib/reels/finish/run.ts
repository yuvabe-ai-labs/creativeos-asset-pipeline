import path from "node:path";
import type { ReelFinishRow } from "@/lib/db/types";
import type { RecordFor } from "@/lib/generations/record-for";
import { buildLines, chooseStressed, tooWide } from "../../../../public/reel-finish/captions.mjs";
import { endSpan, pillBoxes } from "../../../../public/reel-finish/end.mjs";
import { lineRect, placeLines } from "../../../../public/reel-finish/place.mjs";
import { STYLE_RULES } from "../../../../public/reel-finish/styles.mjs";
import { KINDS, pickTransitions } from "../../../../public/reel-finish/transitions.mjs";
import type { CaptionStyle, ClipLook, ClipTransitions, EndMade, EndWords, FinishFault, FinishNote, FinishSettings, FinishStep, HeardWord, ShotText, TransitionKind } from "../schema";
import { CHECK_CLEAN, CHECK_NO_SCRIPT, FINISH_NO_VOICE, END_NOT_MADE, END_STEP_NOT_MADE, PLACE_NOT_LOOKED, checkFound, noteNoPlace, noteTakenOut, noteTooWide, placeResult, stressChosen, transitionsNote, transitionsResult } from "../constants";
import { checkCaptions, namesOf } from "./check";
import { endFiles, endFor, noteOf, type PageEnd } from "./end";
import { cutsFor, failed, keepWords, lookFor, rankedFor, transitionsFor } from "./kept";
import { FinishNotHere } from "./errors";
import { fileFaults, type Measured } from "./render";
import { readHeardWords } from "./rows";
import { captionWords } from "./words";

// Finishing one clip (D723, D730, D732, D734, D739, D742): listen, spell the words as the script does, leave
// out the words the script does not have, choose the words to stress, find what is in the clip so the
// captions stay off faces and the product (D738), choose a transition for some of the clip's cuts,
// decide the end card (end.ts), lay them all over the clip, check the file, keep it. Every outside thing
// it touches comes in as a dep, so the order and the rules are tested without a browser, a database,
// a speech service or a model. The clip itself is never changed.

export type FinishPayload = { reelId: string; clientId: string; versionId: string; clipUrl: string; token: string };

export type FinishDeps = {
  /** The finish's row, for this run's token. Null when it is gone or a newer run holds it. */
  getFinish: (versionId: string, token: string) => Promise<ReelFinishRow | null>;
  saveWords: (versionId: string, token: string, words: HeardWord[]) => Promise<void>;
  setSteps: (versionId: string, token: string, steps: FinishStep[]) => Promise<void>;
  /** `output` null: nothing was laid over the clip. `faults` is always empty now: what was found is left out. */
  complete: (versionId: string, token: string, output: string | null, found: { notes: FinishNote[]; faults: FinishFault[] }, madeWith: FinishSettings & { end: EndMade }) => Promise<void>;
  /** How the reel is finished now: read when the run starts, never from its payload. */
  getSettings: (reelId: string) => Promise<FinishSettings>;
  getProductName: (reelId: string) => Promise<string>;
  /** Asks a model to rank the caption words to stress. Throws when the call fails. */
  rank: (args: { words: HeardWord[]; lines: string[]; product: string; recordFor?: RecordFor }) => Promise<number[]>;
  /** Keeps the ranking, so no later finish of this clip asks again. */
  saveStressed: (versionId: string, token: string, stressed: number[]) => Promise<void>;
  /** The shots of the script the clip was made from, in order; none for a clip kept without them. */
  getShots: (versionId: string) => Promise<ShotText[]>;
  listen: (clipUrl: string) => Promise<HeardWord[]>;
  tmpDir: () => Promise<string>;
  download: (url: string, toFile: string) => Promise<void>;
  measure: (file: string) => Promise<Measured>;
  /** Finds the clip's cuts and where the product, its label and faces are. Throws when it cannot. */
  look: (args: { clipFile: string; dir: string; product: string; recordFor?: RecordFor }) => Promise<ClipLook>;
  /** Keeps what was found, so no later finish of this clip looks again. */
  saveLook: (versionId: string, token: string, look: ClipLook) => Promise<void>;
  /** The clip's cuts, in seconds (D739). Throws when it cannot measure them. */
  cuts: (clipFile: string) => Promise<number[]>;
  /** Asks a model which transitions suit each cut and which cuts matter most. Throws when the call fails. */
  rankTransitions: (args: { shots: ShotText[]; cuts: number[]; product: string; recordFor?: RecordFor }) => Promise<{ ranked: TransitionKind[][]; order: number[] }>;
  /** Keeps the cuts and the ranking, so no later finish of this clip measures or asks again. */
  saveTransitions: (versionId: string, token: string, transitions: ClipTransitions) => Promise<void>;
  /** What the end card needs: the words kept on the reel, the brand's name and logo, and where to buy. */
  getEndInfo: (reelId: string) => Promise<{ words: EndWords | null; brandName: string; logoUrl: string | null; where: string }>;
  /** Asks a model for the end card's line and button words. Throws when it cannot give them. */
  writeEndWords: (args: { shots: ShotText[]; product: string; where: string; recordFor?: RecordFor }) => Promise<{ line: string; button: string }>;
  /** Keeps the words a model wrote, so no later finish of this reel asks again. False when the reel has words already. */
  saveEndWords: (reelId: string, words: EndWords) => Promise<boolean>;
  /** Puts the logo beside the page and returns its file name ("logo.png"). Throws when it cannot. */
  fetchLogo: (url: string, dir: string) => Promise<string>;
  /** The clip's last frame as a picture beside the page ("last.jpg"). Throws when it cannot. */
  lastFrame: (clipFile: string, dir: string) => Promise<string>;
  /** Puts the page, its font, the clip and its variables in `dir`, ready to record. It moves the clip's file,
   *  and can be called again for the same folder.
   *  `look` null: the clip could not be looked at, and the captions stay where they always sat.
   *  `transitions` null: every cut is plain. `end` null: no end card. */
  buildPage: (dir: string, args: { clipFile: string; seconds: number; words: HeardWord[]; style: CaptionStyle; stressed: number[]; look: ClipLook | null;
    transitions: { cuts: number[]; perCut: Array<TransitionKind | null> } | null; end: PageEnd | null }) => Promise<void>;
  render: (args: { dir: string; out: string }) => Promise<{ ok: boolean; seconds: number; tail: string }>;
  /** Stores the finished file and returns its address. */
  upload: (file: string) => Promise<string>;
  cleanUp: (dir: string) => Promise<void>;
  log: (message: string, data?: Record<string, unknown>) => void;
};

const heardLine = (count: number) => (count === 0 ? "No voice heard" : `${count} ${count === 1 ? "word" : "words"} heard`);

/** "replaced": a newer run holds this clip's finish, and this one did nothing. Throws when the
 *  finish could not be made; the caller decides whether it is tried again. */
export async function runReelFinish(payload: FinishPayload, deps: FinishDeps): Promise<"done" | "no-voice" | "replaced"> {
  const { versionId, token, clipUrl } = payload;
  const [row, settings] = await Promise.all([deps.getFinish(versionId, token), deps.getSettings(payload.reelId)]);
  if (!row) return "replaced";
  const style = settings.captionStyle;
  const captioned = style !== "none";
  const moving = KINDS.some((kind) => settings.transitions.includes(kind));
  const carded = settings.endCard !== "none";
  const off = { ...settings, end: { state: "off" as const } };
  if (!captioned && !moving && !carded) {
    // Captions, transitions and the end card off: the clip plays as it was made. Nothing is listened to, asked or made.
    await deps.complete(versionId, token, null, { notes: [], faults: [] }, off);
    return "done";
  }

  // Listening is paid for: words kept by an earlier attempt are used, never asked for again. The voice
  // is heard with captions off too: no transition plays while a sentence is being said.
  // An end card alone needs no voice, so nothing is listened to for it.
  const listening = captioned || moving;
  let words = listening ? readHeardWords(row.words) : [];
  if (words === null) {
    await deps.setSteps(versionId, token, [{ key: "listen", result: null }]);
    words = await deps.listen(clipUrl);
    await keepWords(deps, versionId, token, words);
  }
  let done: FinishStep[] = listening ? [{ key: "listen", result: heardLine(words.length) }] : [];
  if (words.length === 0 && !moving && !carded) {
    await deps.setSteps(versionId, token, done);
    await deps.complete(versionId, token, null, { notes: [], faults: [] }, off);
    return "no-voice";
  }
  // Only the steps that run are written; the same lines are never written twice in a row.
  let said = "";
  const say = async (steps: FinishStep[]) => {
    const text = JSON.stringify(steps);
    if (text !== said) await deps.setSteps(versionId, token, steps);
    said = text;
  };
  const working = (key: FinishStep["key"]) => say([...done, { key, result: null }]);

  await working(captioned && words.length > 0 ? "check" : moving ? "transitions" : "end");
  const dir = await deps.tmpDir();
  try {
    const clipFile = path.join(dir, "clip.mp4");
    await deps.download(clipUrl, clipFile);
    const clip = await deps.measure(clipFile);
    const shots = await deps.getShots(versionId);
    const script = shots.map((s) => s.line.trim()).filter(Boolean);
    // The cuts are measured before the page is built: building it moves the clip's file.
    const measured = moving ? await cutsFor(payload, deps, row, clipFile, shots.length) : null;
    // Decided before the captions are placed, because they stay off the pill only when there is one;
    // its line is said in its turn, after the transitions.
    const card = await endFor(payload, deps, row, settings, shots);
    const own = pillBoxes(card.draw?.kind ?? "none", clip.seconds);

    // The words as drawn: spelt as the script the clip was made from spells them, without the words
    // it does not have. The board's preview draws, and chooses transitions from, the same words.
    const { shown, leftOut } = captionWords(words, script, clip.seconds);
    let notes: FinishNote[] = [];
    const drawn = captioned && shown.length > 0;
    let stressed: number[] = [];
    let look: ClipLook | null = null;
    /** The place step's result, and its line when a shot has no clear place, with these boxes to stay off. */
    let placing: ((own: ReturnType<typeof pillBoxes>) => { result: string; notes: FinishNote[] }) | null = null;
    if (captioned && words.length > 0) {
      // What was left out is said: while it works, and under the reel.
      const rules = STYLE_RULES[style];
      done.push({ key: "check", result: script.length === 0 ? CHECK_NO_SCRIPT : leftOut.length > 0 ? checkFound(leftOut) : CHECK_CLEAN });
      // Slam shows one word at a time by design, so a brief line is not a fault of this clip.
      if (style !== "slam") notes.push(...checkCaptions({ words: shown, clipSeconds: clip.seconds, limits: rules }).notes);
      if (leftOut.length > 0) notes.push({ key: "taken-out", text: noteTakenOut(leftOut) });
      if (drawn) {
        // A model ranks, code picks (D726): one a line of this style, never a joining word, one in five.
        await working("stress");
        const ranked = await rankedFor(payload, deps, row, shown, script);
        const lines = buildLines(shown, clip.seconds, rules);
        stressed = chooseStressed(ranked, lines, shown);
        done.push({ key: "stress", result: stressChosen(stressed.length) });
        // A word still wider than the frame at the smallest size is drawn there, and said.
        const wide = shown.flatMap((w, i) => (tooWide(w.text, rules, stressed.includes(i)) ? [i] : []));
        if (wide.length > 0) notes.push({ key: "too-wide", text: noteTooWide(namesOf(shown, wide)) });

        // A model only finds (D726); the page decides where each shot's captions go, and the same
        // function is run here, on the same lines, to say what it will do.
        await working("place");
        look = await lookFor(payload, deps, row, clipFile, dir);
        const seen = look;
        placing = (boxes) => {
          if (!seen) return { result: PLACE_NOT_LOOKED, notes: [] };
          const moves = placeLines({ lines, rects: lines.map((l) => lineRect(l, shown, rules, stressed)), look: seen, clipSeconds: clip.seconds, own: boxes });
          return { result: placeResult(moves.moved, moves.shots, moves.off), notes: moves.off > 0 ? [{ key: "no-place", text: noteNoPlace(moves.off) }] : [] };
        };
        const placed = placing(own);
        done.push({ key: "place", result: placed.result });
        notes.push(...placed.notes);
      }
    }

    // A model suggests, code decides (D739): only the tiles that are on, never mid-sentence, never the
    // same on neighbouring cuts, at most half the cuts.
    let transitions: { cuts: number[]; perCut: Array<TransitionKind | null> } | null = null;
    let used = 0;
    if (moving) {
      await working("transitions");
      const ranking = measured ? await transitionsFor(payload, deps, row, measured, shots) : null;
      const kept = ranking?.kept ?? null;
      const pick = pickTransitions({ kept, allowed: settings.transitions, words: shown });
      const why = !measured || ranking?.failed ? "not-ranked" : pick.why;
      used = pick.used;
      done.push({ key: "transitions", result: transitionsResult(used, kept?.cuts.length ?? 0, why) });
      const note = transitionsNote(pick.perCut, why);
      if (note) notes.push({ key: "transitions", text: note });
      if (kept && used > 0) transitions = { cuts: kept.cuts, perCut: pick.perCut };
    }

    // The end card's files are fetched here, before the page is built: building it moves the clip's file.
    let end: PageEnd | null = null;
    let madeWith: FinishSettings & { end: EndMade } = { ...settings, end: card.made };
    if (carded) {
      await working("end");
      let note = card.note;
      if (card.draw) {
        const files = await endFiles(payload, deps, card.draw, clipFile, dir);
        end = files.end;
        madeWith = { ...settings, end: files.made };
        // One line for the end card, whatever it has to say.
        if (files.note) note = { key: "end-card", text: note ? `${note.text} ${files.note.text}` : files.note.text };
      }
      done.push({ key: "end", result: card.step });
      if (note) notes.push(note);
    }

    // Captions on and no voice heard: the board says why there are none, with a file or without one.
    // Words heard but all left out already have their own line.
    if (captioned && words.length === 0) notes.push({ key: "no-voice", text: FINISH_NO_VOICE });
    // Nothing to lay over the clip: no caption line, every cut plain and no end card.
    const bare = !drawn && used === 0;
    const asMade = async () => {
      await say(done);
      await deps.complete(versionId, token, null, { notes, faults: [] }, madeWith);
      return captioned ? "no-voice" as const : "done" as const;
    };
    if (bare && !end) return await asMade();

    /** Builds the page with this end card, or none, records it and checks the file. Returns the file. */
    const record = async (withEnd: PageEnd | null, name: string): Promise<string> => {
      await deps.buildPage(dir, { clipFile, seconds: clip.seconds, words: drawn ? shown : [], style, stressed, look, transitions, end: withEnd });
      const out = path.join(dir, name);
      const render = await deps.render({ dir, out });
      if (!render.ok) throw new Error(`the render failed after ${render.seconds.toFixed(0)} s: ${render.tail.slice(-2000)}`);
      const made = await deps.measure(out);
      const wrong = fileFaults(made, endSpan(withEnd?.kind ?? "none", clip.seconds).total);
      if (wrong.length > 0) throw new Error(`the finished file is wrong: ${wrong.join("; ")}`);
      deps.log("[reel-finish] rendered", { versionId, style, transitions: used, endCard: withEnd?.kind ?? "none", renderSeconds: render.seconds, clipSeconds: clip.seconds, finishedSeconds: made.seconds, tail: render.tail.slice(-600) });
      return out;
    };
    await working("render");
    let out: string;
    try {
      out = await record(end, "finished.mp4");
    } catch (e) {
      // Nothing can be recorded here at all (a laptop): the end card is not why.
      if (!end || e instanceof FinishNotHere) throw e;
      // A finish never fails because of its end card: the reel is made once more without it, and says so.
      deps.log("[reel-finish] the reel could not be made with its end card; making it without one", failed(payload, e));
      madeWith = { ...settings, end: { state: "failed" } };
      // With no pill to stay off, the captions are placed as they would be with no end card.
      const placed = placing?.([]);
      done = done.map((s) => (s.key === "end" ? { ...s, result: END_STEP_NOT_MADE } : s.key === "place" && placed ? { ...s, result: placed.result } : s));
      notes = [...notes.filter((n) => n.key !== "end-card" && n.key !== "no-place"), ...(placed?.notes ?? []), noteOf(END_NOT_MADE)];
      if (bare) return await asMade();
      await working("render");
      out = await record(null, "finished-plain.mp4");
    }
    const url = await deps.upload(out);
    await say([...done, { key: "render", result: "Done" }]);
    await deps.complete(versionId, token, url, { notes, faults: [] }, madeWith);
    return "done";
  } finally {
    await deps.cleanUp(dir).catch(() => {});
  }
}
