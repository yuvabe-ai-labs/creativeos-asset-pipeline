// The picture addresses one product page names, the product's own gallery first (D682). Pure: it
// reads strings and requests nothing. It works on two copies of the page, because they differ: the
// crawler's copy has what a browser drew (often only the first gallery picture), and the page as a
// plain request gets it has the rest of the gallery inside its scripts (checked 2026-12-22).
//
// This is a first guess, not a judgement: every picture is still offered, the guess only decides
// which come first and are ticked. Whether an address really is a usable picture is checked when it
// is downloaded.

export type Candidate = { url: string; gallery: boolean };
export const PAGE_CANDIDATES_MAX = 40;

const SMALL_SIDE = 200;
const NOT_A_PICTURE = /\.(?:svg|gif|ico)(?:$|[?#])/i;
const PAGE_FURNITURE = /(?:^|[^a-z])(?:icon|logo|sprite|favicon|badge|payment|placeholder|avatar|flag)s?(?:[^a-z]|$)/;
const IMAGE_ADDRESS = /https:\/\/[^\s"'<>()\\]+?\.(?:jpe?g|png|webp|avif)(?:\?[^\s"'<>()\\]*)?/gi;

/** `&amp;` and the escaped slashes of JSON inside a script, back to plain text. */
const unescaped = (text: string) => text.replace(/&amp;/g, "&").replace(/\\u002f/gi, "/").replace(/\\\//g, "/");

function absolute(raw: string, pageUrl: string): URL | null {
  const text = unescaped(raw.trim());
  if (!text) return null;
  for (const base of [pageUrl, undefined]) {
    try {
      const url = new URL(text, base);
      return url.protocol === "https:" ? url : null;
    } catch { /* a page address that is not one: try the picture's own */ }
  }
  return null;
}

/** What makes two addresses the same picture: the host without a numbered first label (media6.),
 *  and the path without resizing parts ("tr:h-750,w-750", "-800x600", "@2x"). */
function pictureKey(url: URL): { key: string; folder: string; file: string } {
  const host = url.hostname.replace(/^[a-z-]*\d+\./, "");
  const segments = url.pathname.split("/").filter((s) => s && !/[:,=]/.test(s));
  const last = segments.pop() ?? "";
  const file = last.replace(/\.[a-z0-9]+$/i, "").replace(/[-_@]\d(?:\.\d)?x$/i, "").replace(/[-_]\d{2,4}x\d{0,4}$/i, "");
  const folder = `${host}/${segments.join("/")}`;
  return { key: `${folder}/${file}`.toLowerCase(), folder: folder.toLowerCase(), file };
}

/** The largest size an address asks for, or 0 when it names none. */
function sizeHint(href: string): number {
  let best = 0;
  for (const m of href.matchAll(/(?:^|[\/,:_?&-])(?:h|w|width|height)[-_=](\d{2,4})(?!\d)|[-_](\d{2,4})x\d{0,4}(?=\.[a-z]+(?:$|\?))/gi)) {
    best = Math.max(best, Number(m[1] ?? m[2]));
  }
  return best;
}

/** A picture's place in its gallery, when its file name carries one (…_2_display, front-02.jpg). */
function position(file: string): number {
  const m = file.match(/[_-](\d{1,2})(?=[_.-]|$)/);
  return m ? Number(m[1]) : Number.POSITIVE_INFINITY;
}

const attribute = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"))?.slice(1).find((v) => v !== undefined) ?? "";

/** The addresses the crawler's copy draws: each <img> and <source>, without the ones it draws small. */
function drawn(html: string): string[] {
  const out: string[] = [];
  for (const [tag] of html.matchAll(/<(?:img|source)\b[^>]*>/gi)) {
    const side = Math.min(...[attribute(tag, "width"), attribute(tag, "height")].map((v) => (/^\d+$/.test(v) ? Number(v) : Number.POSITIVE_INFINITY)));
    if (side < SMALL_SIDE) continue;
    out.push(attribute(tag, "src"), attribute(tag, "data-src"));
    for (const name of ["srcset", "data-srcset"]) for (const part of attribute(tag, name).split(",")) out.push(part.trim().split(/\s+/)[0] ?? "");
  }
  return out.filter(Boolean);
}

/** The images a schema.org Product entry lists, in its order. Entries may sit inside an @graph. */
function productImages(jsonLd: readonly unknown[]): string[] {
  const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  const entries = jsonLd.flatMap((e) => (isObject(e) && Array.isArray(e["@graph"]) ? [e, ...e["@graph"]] : [e]));
  for (const entry of entries) {
    if (!isObject(entry) || ![entry["@type"]].flat().includes("Product")) continue;
    const images = [entry.image].flat().map((i) => (typeof i === "string" ? i : isObject(i) && typeof i.url === "string" ? i.url : ""));
    if (images.some(Boolean)) return images.filter(Boolean);
  }
  return [];
}

export function candidatePictures(page: {
  pageUrl: string; html: string; plainHtml: string;
  openGraph: ReadonlyArray<{ property: string; content: string }>; jsonLd: readonly unknown[];
}): Candidate[] {
  const listed = productImages(page.jsonLd);
  const main = listed[0] ?? page.openGraph.find((o) => o.property === "og:image")?.content ?? "";
  const mainUrl = main ? absolute(main, page.pageUrl) : null;
  // A page that lists the product's own pictures has said which they are: only those are the
  // gallery. With one main picture alone, the pictures filed beside it are taken to be the rest of
  // it. (Shops often keep every product's pictures in one folder, so the folder is the weaker sign.)
  const mainFolder = mainUrl && listed.length < 2 ? pictureKey(mainUrl).folder : null;

  type Entry = { url: string; size: number; listed: number; place: number; seen: number; gallery: boolean };
  const found = new Map<string, Entry>();
  const take = (raw: string, listedAt = Number.POSITIVE_INFINITY) => {
    const url = absolute(raw, page.pageUrl);
    if (!url || NOT_A_PICTURE.test(url.pathname) || PAGE_FURNITURE.test(url.pathname.toLowerCase())) return;
    const { key, folder, file } = pictureKey(url);
    const href = url.toString();
    // An address that names no size is the original: it beats every resized copy of itself.
    const size = sizeHint(href) || Number.POSITIVE_INFINITY;
    const before = found.get(key);
    if (before) {
      if (size > before.size) Object.assign(before, { url: href, size });
      before.listed = Math.min(before.listed, listedAt);
      before.gallery ||= Number.isFinite(listedAt);
      return;
    }
    found.set(key, { url: href, size, listed: listedAt, place: position(file), seen: found.size, gallery: Number.isFinite(listedAt) || folder === mainFolder });
  };

  listed.forEach((raw, i) => take(raw, i));
  if (main && listed.length === 0) take(main, 0);
  drawn(page.html).forEach((raw) => take(raw));
  for (const [raw] of unescaped(page.plainHtml).matchAll(IMAGE_ADDRESS)) take(raw);

  const all = [...found.values()];
  const own = all.filter((e) => e.gallery).sort((a, b) => a.listed - b.listed || a.place - b.place || a.seen - b.seen);
  const rest = all.filter((e) => !e.gallery).sort((a, b) => a.seen - b.seen);
  return [...own, ...rest].slice(0, PAGE_CANDIDATES_MAX).map((e) => ({ url: e.url, gallery: e.gallery }));
}
