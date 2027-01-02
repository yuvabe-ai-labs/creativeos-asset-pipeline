// Whether a downloaded logo is a picture the finish page can draw (D742), told from its bytes: an
// address can answer 200 with a web page, and an SVG may not say its size. Told before the page is
// built, so the reel is made with the brand's name instead and says so. Pure, and no image library.

/** A logo bigger than this is not used: the page would have to draw it in every frame. */
export const LOGO_MAX_BYTES = 5 * 1024 * 1024;

const startsWith = (bytes: Uint8Array, mark: readonly number[], at = 0) => mark.every((b, i) => bytes[at + i] === b);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPG = [0xff, 0xd8, 0xff];

/** What may stand before an SVG's root: white space, the XML line, comments and a doctype. */
const BEFORE_ROOT = /^(?:\s+|<\?[^]*?\?>|<!--[^]*?-->|<!DOCTYPE[^>[]*(?:\[[^\]]*\])?[^>]*>)/i;
/** The root's opening tag; an attribute's value may hold a ">". */
const ROOT = /^<svg(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*>/;
const ATTRIBUTE = /\s(viewBox|width|height)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** A length above nothing. A percentage is a share of the page, not a size of the picture's own. */
const isLength = (v: string | undefined) => !!v && !v.includes("%") && parseFloat(v) > 0;

function usableSvg(bytes: Uint8Array): boolean {
  // The decoder takes a byte mark off by itself.
  let text = new TextDecoder().decode(bytes);
  for (let before = BEFORE_ROOT.exec(text); before; before = BEFORE_ROOT.exec(text)) text = text.slice(before[0].length);
  const root = ROOT.exec(text)?.[0];
  if (!root) return false;
  const own = new Map([...root.matchAll(ATTRIBUTE)].map((m) => [m[1], m[2] ?? m[3]]));
  const box = (own.get("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  return (box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0) || (isLength(own.get("width")) && isLength(own.get("height")));
}

/** `ext` is the file's own, as it is served to the page. It only tells a drawing from a photo: a browser
 *  reads a PNG, a JPG or a WebP by its bytes, whichever of the three its name says, but an SVG only by its name. */
export function usableLogo(bytes: Uint8Array, ext: string): boolean {
  if (ext === "svg") return usableSvg(bytes);
  return startsWith(bytes, PNG) || startsWith(bytes, JPG) || (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8));
}
