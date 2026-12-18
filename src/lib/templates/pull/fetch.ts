import "server-only";
import { PULL_FAILED, PULL_TOO_BIG, PULL_UNREACHABLE, TEMPLATE_CLIP_MAX_SIZE } from "../constants";
import { isPinterestHost, parsePinUrl, PIN_VIDEO_HOST } from "./pin";

// The pull's requests to addresses that came from what an admin pasted (spec §4). Every request
// is checked immediately before it is made: a pin page only on Pinterest's own hosts, a video
// only from v1.pinimg.com. fetch never follows a redirect on its own; the page's hops are
// followed here, each checked like the first.

/** A failure that ends the pull with one of its sentences. */
export class PullError extends Error {
  constructor(readonly sentence: string) {
    super(sentence);
  }
}

/** The redirects a pin link may take before it lands (pin.it goes through Pinterest's own hosts). */
export const MAX_PAGE_HOPS = 5;
/** A pin page is far under this; anything past it is not read. */
export const PAGE_MAX_BYTES = 2 * 1024 * 1024;

/** A normal desktop browser, and nothing that names this app, its user or the project. */
const BROWSER_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Accept-Language": "en",
};

const plainHttps = (url: URL) => url.protocol === "https:" && !url.username && !url.password && url.port === "";

/** A page the pull may ask for: https, no login, no port, one of Pinterest's own hosts. */
export const isPinPageUrl = (url: URL) => plainHttps(url) && isPinterestHost(url.hostname);

/** A pin's own page: a pin link that is not the pin.it short link (that one must redirect to a pin). */
const isPinPage = (url: URL) => parsePinUrl(url.href) !== null && url.hostname.toLowerCase() !== "pin.it";

/** A video the pull may download: https, no login, no port, exactly v1.pinimg.com. */
export function isPinVideoUrl(href: string): boolean {
  try {
    const url = new URL(href);
    return plainHttps(url) && url.hostname === PIN_VIDEO_HOST;
  } catch {
    return false;
  }
}

/** Reads at most `max` bytes of a body, stopping (and cancelling the rest) as soon as it passes
 *  them. `over` says whether there was more. */
export async function readUpTo(res: Response, max: number): Promise<{ bytes: Buffer; over: boolean }> {
  if (!res.body) return { bytes: Buffer.alloc(0), over: false };
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return { bytes: Buffer.concat(chunks, total), over: false };
    chunks.push(value);
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return { bytes: Buffer.concat(chunks, total).subarray(0, max), over: true };
    }
  }
}

const discard = (res: Response) => res.body?.cancel().catch(() => {});

/** Opens a pin's page, following its redirects by hand: every hop is checked before it is asked
 *  for, and the page that answers must be a pin. Returns the page (cut to PAGE_MAX_BYTES) and the
 *  address it answered at. Anything else is PULL_UNREACHABLE, with no further request. */
export async function openPinPage(start: URL, fetchImpl: typeof fetch): Promise<{ html: string; url: string }> {
  let url = start;
  for (let hop = 0; hop <= MAX_PAGE_HOPS; hop++) {
    if (!isPinPageUrl(url)) throw new PullError(PULL_UNREACHABLE);
    const res = await fetchImpl(url.href, { redirect: "manual", headers: BROWSER_HEADERS });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await discard(res);
      if (!location) throw new PullError(PULL_UNREACHABLE);
      try {
        url = new URL(location, url);
      } catch {
        throw new PullError(PULL_UNREACHABLE);
      }
      continue;
    }
    if (res.status !== 200 || !isPinPage(url)) {
      await discard(res);
      throw new PullError(PULL_UNREACHABLE);
    }
    const { bytes } = await readUpTo(res, PAGE_MAX_BYTES);
    return { html: bytes.toString("utf8"), url: url.href };
  }
  throw new PullError(PULL_UNREACHABLE);
}

/** Downloads a pin's video file from v1.pinimg.com, never past the size limit. */
export async function downloadPinVideo(href: string, fetchImpl: typeof fetch): Promise<Buffer> {
  if (!isPinVideoUrl(href)) throw new PullError(PULL_FAILED);
  const res = await fetchImpl(href, { redirect: "manual", headers: BROWSER_HEADERS });
  if (res.status !== 200) {
    await discard(res);
    throw new PullError(PULL_FAILED);
  }
  if (Number(res.headers.get("content-length") ?? 0) > TEMPLATE_CLIP_MAX_SIZE) {
    await discard(res);
    throw new PullError(PULL_TOO_BIG);
  }
  const { bytes, over } = await readUpTo(res, TEMPLATE_CLIP_MAX_SIZE);
  if (over) throw new PullError(PULL_TOO_BIG);
  if (bytes.length === 0) throw new PullError(PULL_FAILED);
  return bytes;
}

/** Downloads a video this app stored, never past the size limit (it was checked when uploaded). */
export async function downloadStoredClip(href: string, fetchImpl: typeof fetch): Promise<Buffer> {
  const res = await fetchImpl(href, { redirect: "manual" });
  if (res.status !== 200) {
    await discard(res);
    throw new PullError(PULL_FAILED);
  }
  const { bytes, over } = await readUpTo(res, TEMPLATE_CLIP_MAX_SIZE);
  if (over || bytes.length === 0) throw new PullError(PULL_FAILED);
  return bytes;
}
