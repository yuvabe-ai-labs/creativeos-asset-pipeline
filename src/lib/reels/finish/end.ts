import type { ReelFinishRow } from "@/lib/db/types";
import type { EndMade, EndWords, FinishNote, FinishSettings, ShotText } from "../schema";
import { END_LOGO_UNUSABLE, END_NOT_MADE, END_NO_WORDS, END_STEP_NOT_MADE, END_STEP_NO_WORDS, END_STEP_READY, END_STEP_WAITING, END_WORDS_NOT_KEPT, endWaiting } from "../constants";
import { endWaits, hasEndWords } from "../rules";
import { failed, recordFor, saveTrying } from "./kept";
import type { FinishDeps, FinishPayload } from "./run";

// A reel's end card, decided for one finish (D740): the words kept on the reel, or written now and
// kept, then the logo. Nothing here fails the finish (D733): what cannot be had is left out, and a
// line under the reel says so.

/** What the end card draws. `mark`: the logo, or the brand's name after a skip while the brand has no logo. */
type EndDraw = { kind: "over" | "card" | "full"; words: EndWords; mark: "logo" | "name"; brandName: string; logoUrl: string | null };
export type EndDecision = { made: EndMade; step: string; note: FinishNote | null; draw: EndDraw | null };
/** The end card as the page is handed it: `logo` and `last` are file names beside the page. */
export type PageEnd = { kind: EndDraw["kind"]; words: EndWords; mark: "logo" | "name"; brandName: string; logo: string | null; last: string | null };

export const noteOf = (text: string): FinishNote => ({ key: "end-card", text });
const NO_WORDS: EndDecision = { made: { state: "no-words" }, step: END_STEP_NO_WORDS, note: noteOf(END_NO_WORDS), draw: null };
const NOT_MADE: EndDecision = { made: { state: "failed" }, step: END_STEP_NOT_MADE, note: noteOf(END_NOT_MADE), draw: null };

/** The words a model writes now, kept on the reel so no later finish asks again (rule 12). Words a
 *  person typed meanwhile are the ones used. Words that cannot be kept are still used in this finish.
 *  `kept`: the words are on the reel. Null when they could not be written: nothing is kept, so the next
 *  finish asks again. */
async function wordsNow(payload: FinishPayload, deps: FinishDeps, row: ReelFinishRow, shots: ShotText[], where: string): Promise<{ words: EndWords; kept: boolean } | null> {
  let words: EndWords;
  try {
    const wrote = await deps.writeEndWords({ shots, product: await deps.getProductName(payload.reelId), where, recordFor: recordFor(payload, row) });
    words = { line: wrote.line, button: wrote.button, where };
  } catch (e) {
    deps.log("[reel-finish] the end card's words could not be written", failed(payload, e));
    return null;
  }
  try {
    if (await saveTrying(() => deps.saveEndWords(payload.reelId, words))) return { words, kept: true };
    const typed = (await deps.getEndInfo(payload.reelId)).words;
    if (hasEndWords(typed)) return { words: typed, kept: true };
  } catch (e) {
    deps.log("[reel-finish] the end card's words could not be kept; the next finish asks again", failed(payload, e));
  }
  return { words, kept: false };
}

/** Decides the reel's end card for this finish and says so. Never throws. `draw` null: no end card is laid.
 *  The words are written before the wait for a logo is decided, so a waiting reel already has words to
 *  correct; the wait wins over words that could not be written, as in expectedEnd (rules.ts). */
export async function endFor(payload: FinishPayload, deps: FinishDeps, row: ReelFinishRow, settings: FinishSettings, shots: ShotText[]): Promise<EndDecision> {
  const kind = settings.endCard;
  if (kind === "none") return { made: { state: "off" }, step: "", note: null, draw: null };
  let info: Awaited<ReturnType<FinishDeps["getEndInfo"]>>;
  try {
    info = await deps.getEndInfo(payload.reelId);
  } catch (e) {
    deps.log("[reel-finish] what the end card needs could not be read; finishing without an end card", failed(payload, e));
    return NOT_MADE;
  }
  // Where to buy as a person typed it wins over the one looked up.
  const where = info.words?.where || info.where;
  const own = hasEndWords(info.words) ? { words: info.words, kept: true } : await wordsNow(payload, deps, row, shots, where);
  if (endWaits(settings, !!info.logoUrl)) return { made: { state: "waiting" }, step: END_STEP_WAITING, note: noteOf(endWaiting(info.brandName)), draw: null };
  if (!own) return NO_WORDS;
  const { words, kept } = own;
  // A skip holds only while the brand has no logo: one added later is used at the next finish.
  const mark = info.logoUrl ? "logo" : "name";
  return { made: { state: "made", words, mark }, step: END_STEP_READY, note: kept ? null : noteOf(END_WORDS_NOT_KEPT), draw: { kind, words, mark, brandName: info.brandName, logoUrl: info.logoUrl } };
}

/** Puts the files the end card shows beside the page: the logo, and the clip's last frame for
 *  the two looks that come after it: Card sits on it, and Full page opens over it.
 *  Before the page is built: building it moves the clip's file. Never throws: with no logo file the
 *  brand's name is drawn and the reel says so, and with no last frame both are on plain dark,
 *  which only the log says: a person can do nothing about it. */
export async function endFiles(payload: FinishPayload, deps: FinishDeps, draw: EndDraw, clipFile: string, dir: string): Promise<{ made: EndMade; note: FinishNote | null; end: PageEnd }> {
  const orNull = (file: Promise<string>, message: string) => file.catch((e) => { deps.log(message, failed(payload, e)); return null; });
  const [logo, last] = await Promise.all([
    draw.mark === "logo" && draw.logoUrl ? orNull(deps.fetchLogo(draw.logoUrl, dir), "[reel-finish] the logo could not be used; the end card shows the brand's name") : null,
    draw.kind !== "over" ? orNull(deps.lastFrame(clipFile, dir), "[reel-finish] the clip's last frame could not be taken; the end card is on plain dark") : null,
  ]);
  const { kind, words, brandName } = draw;
  const mark = logo ? "logo" : "name";
  const unusable = mark !== draw.mark;
  return {
    made: { state: "made", words, mark, ...(unusable ? { unusable } : {}) },
    note: unusable ? noteOf(END_LOGO_UNUSABLE) : null,
    end: { kind, words, mark, brandName, logo, last },
  };
}
