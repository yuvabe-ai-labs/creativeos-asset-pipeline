// Types of preview.mjs, for the app's tests.
import type { Look } from "./place.mjs";
export type PreviewInputs = { clipUrl: string; words: Array<{ text: string; start: number; end: number }>; ranked: number[]; style: string; look: Look | null };
export function previewInputs(message: unknown, origin: string, ownOrigin: string): PreviewInputs | null;
export function startPreview(page: { footage: unknown; draw: (inputs: object) => { time: (t: number) => void }; clear: () => void }): void;
