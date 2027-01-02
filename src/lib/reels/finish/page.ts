// What the finish page needs for one clip (D730). The page itself is public/reel-finish/: HyperFrames
// reads every duration from the markup before any script runs, so the clip's length is written into
// the page's text, and the words go in as a variable.

/** Kept here as well as in schema.ts's HeardWord so this file has no imports: the local render script loads it. */
type Word = { text: string; start: number; end: number };

const TOKENS = ["__SECONDS__", "__TOTAL__", "__END_START__", "__END_SECONDS__"];

/** The page for a clip of this length: every token in the template becomes its seconds, to 3 decimals.
 *  __SECONDS__ is the clip, __TOTAL__ the finished reel, __END_START__ and __END_SECONDS__ the end card's
 *  time (endSpan in public/reel-finish/end.mjs). With no end card its layer is written from 0 for the
 *  clip's length, so HyperFrames always reads a real duration; the layer is hidden then.
 *  All four have to be there: a page missing one would be recorded at the wrong length. */
export function pageHtml(template: string, span: { clipSeconds: number; total: number; endStart: number; endSeconds: number }): string {
  const missing = TOKENS.filter((token) => !template.includes(token));
  if (missing.length > 0) throw new Error(`The finish page names no duration (${missing.join(", ")})`);
  const shown = span.endSeconds > 0;
  return template
    .replaceAll("__SECONDS__", span.clipSeconds.toFixed(3))
    .replaceAll("__TOTAL__", span.total.toFixed(3))
    .replaceAll("__END_START__", (shown ? span.endStart : 0).toFixed(3))
    .replaceAll("__END_SECONDS__", (shown ? span.endSeconds : span.clipSeconds).toFixed(3));
}

/** What was found in the clip (schema.ts's ClipLook, kept here for the same reason). */
type Look = { cuts: readonly number[]; frames: ReadonlyArray<{ t: number; found: ReadonlyArray<{ kind: string; x: number; y: number; w: number; h: number }> }> };

/** Which cut gets which transition (schema.ts's TransitionKind, or null for a plain cut), kept here for the same reason. */
type Transitions = { cuts: readonly number[]; perCut: ReadonlyArray<string | null> };

/** The page's variables file. HyperFrames variables are strings, so the words, the stressed word
 *  indexes, what was found in the clip, the transitions and the end card travel as JSON text. `style` is one of the
 *  styles (public/reel-finish/styles.mjs), or "none" with no words. `look` null: the clip was not looked
 *  at, and captions stay at home. `transitions` null: every cut is plain.
 *  `end` null: no end card. */
export function renderVars(words: readonly Word[], style: string, stressed: readonly number[], look: Look | null, transitions: Transitions | null = null, end: object | null = null): { words: string; style: string; stressed: string; look: string; transitions: string; end: string } {
  return { words: JSON.stringify(words.map(({ text, start, end }) => ({ text, start, end }))), style, stressed: JSON.stringify(stressed), look: JSON.stringify(look ?? null), transitions: JSON.stringify(transitions ?? null), end: JSON.stringify(end ?? null) };
}
