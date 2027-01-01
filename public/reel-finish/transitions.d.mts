// Types of transitions.mjs, for the app's tests and code that import it.
export type TransitionKind = "flash" | "leak" | "zoom" | "whip" | "dip";
export type ClipTransitions = { cuts: number[]; shots: number; ranked: TransitionKind[][] | null; order: number[] };
export type TransitionWhy = "ok" | "no-cuts" | "none-allowed" | "no-match" | "not-ranked";
export type HeardWord = { text: string; start: number };
export type EffectSpan = { kind: TransitionKind; index: number; cut: number; from: number; to: number };
export const KINDS: readonly TransitionKind[];
export const LIMITS: { maxCuts: number; sentenceLead: number };
export const TIMING: {
  flash: { in: number; out: number; peak: number };
  dip: { in: number; out: number; peak: number };
  leak: { in: number; out: number; shift: number };
  zoom: { in: number; out: number; scale: number };
  whip: { in: number; out: number; shift: number; scale: number; blur: number };
};
export function cleanTransitions(value: unknown): ClipTransitions | null;
export function midSentence(cut: number, words: readonly HeardWord[]): boolean;
export function pickTransitions(args: { kept: ClipTransitions | null; allowed: readonly string[]; words: readonly HeardWord[] }): {
  perCut: Array<TransitionKind | null>; used: number; why: TransitionWhy;
};
export function effectSpans(perCut: ReadonlyArray<TransitionKind | null>, cuts: readonly number[], clipSeconds: number): EffectSpan[];
