// Types of styles.mjs, for the app's tests and code that import it.
export type DrawnStyle = "highlight" | "karaoke" | "slam" | "editorial";
export type StyleRule = { maxWords: number; maxChars: number; size: number; where: "low" | "middle"; letter: number; pad: number; keySize?: number };
export const STYLE_RULES: Record<DrawnStyle, StyleRule>;
export const FALLBACK_STYLE: DrawnStyle;
