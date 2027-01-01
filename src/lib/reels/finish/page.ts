// What the finish page needs for one clip (D730). The page itself is public/reel-finish/: HyperFrames
// reads every duration from the markup before any script runs, so the clip's length is written into
// the page's text, and the words go in as a variable.

/** Kept here as well as in schema.ts's HeardWord so this file has no imports: the local render script loads it. */
type Word = { text: string; start: number; end: number };

const SECONDS_TOKEN = "__SECONDS__";

/** The page for a clip of this length: every __SECONDS__ in the template becomes the seconds, to 3 decimals. */
export function pageHtml(template: string, seconds: number): string {
  if (!template.includes(SECONDS_TOKEN)) throw new Error(`The finish page names no duration (${SECONDS_TOKEN})`);
  return template.replaceAll(SECONDS_TOKEN, seconds.toFixed(3));
}

/** What was found in the clip (schema.ts's ClipLook, kept here for the same reason). */
type Look = { cuts: readonly number[]; frames: ReadonlyArray<{ t: number; found: ReadonlyArray<{ kind: string; x: number; y: number; w: number; h: number }> }> };

/** Which cut gets which transition (schema.ts's TransitionKind, or null for a plain cut), kept here for the same reason. */
type Transitions = { cuts: readonly number[]; perCut: ReadonlyArray<string | null> };

/** The page's variables file. HyperFrames variables are strings, so the words, the stressed word
 *  indexes, what was found in the clip and the transitions travel as JSON text. `style` is one of the
 *  styles (public/reel-finish/styles.mjs), or "none" with no words. `look` null: the clip was not looked
 *  at, and captions stay at home. `transitions` null: every cut is plain. */
export function renderVars(words: readonly Word[], style: string, stressed: readonly number[], look: Look | null, transitions: Transitions | null = null): { words: string; style: string; stressed: string; look: string; transitions: string } {
  return { words: JSON.stringify(words.map(({ text, start, end }) => ({ text, start, end }))), style, stressed: JSON.stringify(stressed), look: JSON.stringify(look ?? null), transitions: JSON.stringify(transitions ?? null) };
}
