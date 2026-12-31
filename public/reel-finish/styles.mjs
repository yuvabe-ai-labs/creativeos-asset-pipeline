// The caption styles a reel can be finished in (D734), and the limits each breaks its lines by.
// Plain JavaScript with no imports, like captions.mjs: the page, the worker and the tests load it.

/**
 * `maxWords` and `maxChars`: when a line is full. `size`: the style's letter size in a 1080 x 1920
 * frame, pixels. `where`: low, above the apps' own buttons, or mid-frame.
 */
export const STYLE_RULES = {
  highlight: { maxWords: 3, maxChars: 18, size: 72, where: "low" },
  karaoke: { maxWords: 5, maxChars: 28, size: 56, where: "low" },
  slam: { maxWords: 1, maxChars: 14, size: 150, where: "middle" },
  editorial: { maxWords: 4, maxChars: 24, size: 60, where: "low" },
};

/** The style a page draws when it is handed none it knows. */
export const FALLBACK_STYLE = "highlight";
