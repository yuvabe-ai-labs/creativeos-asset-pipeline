// Types of captions.mjs, for the app's tests and code that import it.
export type CaptionWord = { text: string; start: number; end: number };
export type CaptionLine = { from: number; to: number; start: number; end: number };
export const LINE_LIMITS: { maxWords: number; maxChars: number };
export const PAUSE: number;
export const HOLD: number;
export const FLOOR: number;
export const SAFE: { top: number; bottom: number; side: number; width: number };
export const SMALL_WORDS: Set<string>;
export const STRESS_ONE_IN: number;
export function buildLines(words: readonly CaptionWord[], clipSeconds: number, limits?: { maxWords: number; maxChars: number }): CaptionLine[];
export function chooseStressed(ranked: readonly number[], lines: ReadonlyArray<{ from: number; to: number }>, words: ReadonlyArray<{ text: string }>): number[];
export function tooWide(text: string, rule: { size: number; letter: number; pad: number; keySize?: number }, stressed?: boolean): boolean;
export function fitScale(measured: { widestWord: number; rows: number; lineWidth: number }): number;
