// Types of preview.mjs, for the app's tests.
import type { EndCard } from "./end.mjs";
import type { Look } from "./place.mjs";
import type { ClipTransitions } from "./transitions.mjs";
export type PreviewInputs = {
  clipUrl: string; words: Array<{ text: string; start: number; end: number }>; ranked: number[]; style: string; look: Look | null;
  transitions: ClipTransitions | null; allowed: string[]; end: Omit<EndCard, "last"> | null;
};
export function previewInputs(message: unknown, origin: string, ownOrigin: string): PreviewInputs | null;
export function startPreview(page: { footage: unknown; draw: (inputs: object) => { time: (t: number) => void } }): void;
