// Types of captions.mjs, for the app's tests and code that import it.
export type CaptionWord = { text: string; start: number; end: number };
export type CaptionLine = { from: number; to: number; start: number; end: number };
export const LINE_LIMITS: { maxWords: number; maxChars: number };
export const PAUSE: number;
export const HOLD: number;
export const FLOOR: number;
export const SAFE: { top: number; bottom: number; side: number; width: number };
export function buildLines(words: readonly CaptionWord[], clipSeconds: number): CaptionLine[];
export function fitScale(measured: { widestWord: number; rows: number; lineWidth: number }): number;
