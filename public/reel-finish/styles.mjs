// The caption styles a reel can be finished in (D734), and the limits each breaks its lines by.
// Plain JavaScript with no imports, like captions.mjs: the page, the worker and the tests load it.

/**
 * `maxWords` and `maxChars`: when a line is full. `size`: the style's letter size in a 1080 x 1920
 * frame, pixels. `where`: low, above the apps' own buttons, or mid-frame.
 * For telling a word too long for the frame without a browser (captions.mjs, tooWide): `letter` is
 * about how wide one letter is, as a share of the letter size; `keySize` the size of a stressed
 * word when it differs; `pad` the room a backing takes from the line, pixels.
 */
export const STYLE_RULES = {
  highlight: { maxWords: 3, maxChars: 18, size: 72, where: "low", letter: 0.7, pad: 28 },
  karaoke: { maxWords: 5, maxChars: 28, size: 56, where: "low", letter: 0.56, pad: 80 },
  slam: { maxWords: 1, maxChars: 14, size: 150, where: "middle", letter: 0.66, pad: 0 },
  editorial: { maxWords: 4, maxChars: 24, size: 60, where: "low", letter: 0.56, keySize: 96, pad: 0 },
};

/** The style a page draws when it is handed none it knows. */
export const FALLBACK_STYLE = "highlight";
