// Types of end.mjs, for the app's tests and code that import it.
export type EndKind = "over" | "card" | "full";
export type EndWords = { line: string; button: string; where: string };
export const END_KINDS: readonly ["over", "card", "full"];
export const END: { overSeconds: 3; afterSeconds: 2.6 };
export const END_LIMITS: { line: 40; button: 24; where: 32 };
export function endSpan(kind: string, clipSeconds: number): { start: number; seconds: number; total: number };
export function cleanEndWords(value: unknown): EndWords | null;
export function endParts(kind: string, words: EndWords): EndWords;
export const PILL: { x: number; y: number; w: number; h: number };
export function pillBoxes(kind: string, clipSeconds: number): Array<{ from: number; to: number; x: number; y: number; w: number; h: number }>;
export type EndCard = { kind: EndKind; words: EndWords; mark: "logo" | "name"; brandName: string; logo: string | null; last: string | null };
export function cleanEnd(value: unknown): EndCard | null;
export function needsPlate(rgba: ArrayLike<number>): boolean;
