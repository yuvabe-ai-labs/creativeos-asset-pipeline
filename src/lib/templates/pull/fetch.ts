import "server-only";
import { PULL_FAILED, PULL_REEL_TOO_BIG, PULL_TOO_BIG, PULL_UNREACHABLE, TEMPLATE_CLIP_MAX_SIZE } from "../constants";
import { isInstagramVideoUrl } from "./instagram";
import { isFinishedPlaylist, isMasterPlaylist, isPinterestHost, parsePinUrl, PIN_VIDEO_HOST, playlistLinks } from "./pin";

// The pull's requests to addresses that came from what an admin pasted (spec §4). Every request
// is checked immediately before it is made: a pin page only on Pinterest's own hosts, a pin's
// video only from v1.pinimg.com, a reel's video only from Instagram's own video hosts (D741).
// fetch never follows a redirect on its own; the page's hops are followed here, each checked like
// the first.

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
/** A stream playlist is far under this. */
export const PLAYLIST_MAX_BYTES = 1024 * 1024;
/** A master playlist names one playlist per size, sound and trick-play track; more than this is not a pin's. */
export const MAX_VARIANT_PLAYLISTS = 24;
/** How long a page, hop or playlist request may take, and how long a video download may. */
const PAGE_TIMEOUT_MS = 30_000;
const VIDEO_TIMEOUT_MS = 120_000;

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

/** A request that never follows a redirect and gives up after `timeoutMs`. Any failure to get an
 *  answer (a timeout, a dropped connection) ends as `sentence`. */
async function ask(fetchImpl: typeof fetch, href: string, timeoutMs: number, sentence: string, headers?: Record<string, string>): Promise<Response> {
  try {
    return await fetchImpl(href, { redirect: "manual", headers, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new PullError(sentence);
  }
}

/** Reads a body up to `max` bytes; a body that breaks off (a timeout mid-read) ends as `sentence`. */
async function readOrFail(res: Response, max: number, sentence: string): Promise<{ bytes: Buffer; over: boolean }> {
  try {
    return await readUpTo(res, max);
  } catch {
    throw new PullError(sentence);
  }
}

/** Opens a pin's page, following its redirects by hand: every hop is checked before it is asked
 *  for, and the page that answers must be a pin. Returns the page (cut to PAGE_MAX_BYTES) and the
 *  address it answered at. Anything else is PULL_UNREACHABLE, with no further request. */
export async function openPinPage(start: URL, fetchImpl: typeof fetch): Promise<{ html: string; url: string }> {
  let url = start;
  for (let hop = 0; hop <= MAX_PAGE_HOPS; hop++) {
    if (!isPinPageUrl(url)) throw new PullError(PULL_UNREACHABLE);
    const res = await ask(fetchImpl, url.href, PAGE_TIMEOUT_MS, PULL_UNREACHABLE, BROWSER_HEADERS);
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
    const { bytes } = await readOrFail(res, PAGE_MAX_BYTES, PULL_UNREACHABLE);
    return { html: bytes.toString("utf8"), url: url.href };
  }
  throw new PullError(PULL_UNREACHABLE);
}

/** Downloads a video file from an address `allowed` passes, never through a redirect and never
 *  past the size limit; over it ends as `tooBig`. */
async function downloadVideo(href: string, fetchImpl: typeof fetch, allowed: (href: string) => boolean, tooBig: string): Promise<Buffer> {
  if (!allowed(href)) throw new PullError(PULL_FAILED);
  const res = await ask(fetchImpl, href, VIDEO_TIMEOUT_MS, PULL_FAILED, BROWSER_HEADERS);
  if (res.status !== 200) {
    await discard(res);
    throw new PullError(PULL_FAILED);
  }
  if (Number(res.headers.get("content-length") ?? 0) > TEMPLATE_CLIP_MAX_SIZE) {
    await discard(res);
    throw new PullError(tooBig);
  }
  const { bytes, over } = await readOrFail(res, TEMPLATE_CLIP_MAX_SIZE, PULL_FAILED);
  if (over) throw new PullError(tooBig);
  if (bytes.length === 0) throw new PullError(PULL_FAILED);
  return bytes;
}

/** Downloads a pin's video file from v1.pinimg.com, never past the size limit. */
export const downloadPinVideo = (href: string, fetchImpl: typeof fetch) => downloadVideo(href, fetchImpl, isPinVideoUrl, PULL_TOO_BIG);

/** Downloads a reel's video file from Instagram's own video hosts, never past the size limit. The
 *  address is signed and short-lived: it is asked for as soon as the provider hands it over. */
export const downloadInstagramVideo = (href: string, fetchImpl: typeof fetch) => downloadVideo(href, fetchImpl, isInstagramVideoUrl, PULL_REEL_TOO_BIG);

/** Downloads a video this app stored, never past the size limit (it was checked when uploaded). */
export async function downloadStoredClip(href: string, fetchImpl: typeof fetch): Promise<Buffer> {
  const res = await ask(fetchImpl, href, VIDEO_TIMEOUT_MS, PULL_FAILED);
  if (res.status !== 200) {
    await discard(res);
    throw new PullError(PULL_FAILED);
  }
  const { bytes, over } = await readOrFail(res, TEMPLATE_CLIP_MAX_SIZE, PULL_FAILED);
  if (over || bytes.length === 0) throw new PullError(PULL_FAILED);
  return bytes;
}

/** One playlist's links, each checked to be on v1.pinimg.com, and whether it is a master. The
 *  playlist is asked for only from there, never through a redirect, read only up to 1 MB, and
 *  refused unless plainly well-formed (playlistLinks) and, when it lists segments, finished
 *  (isFinishedPlaylist): ffmpeg would load an unfinished one again, unchecked. */
async function vettedPlaylist(href: string, fetchImpl: typeof fetch): Promise<{ links: string[]; master: boolean }> {
  if (!isPinVideoUrl(href)) throw new PullError(PULL_FAILED);
  const res = await ask(fetchImpl, href, PAGE_TIMEOUT_MS, PULL_FAILED, BROWSER_HEADERS);
  if (res.status !== 200) {
    await discard(res);
    throw new PullError(PULL_FAILED);
  }
  const { bytes, over } = await readOrFail(res, PLAYLIST_MAX_BYTES, PULL_FAILED);
  if (over) throw new PullError(PULL_FAILED);
  const text = bytes.toString("utf8");
  const links = playlistLinks(text, href);
  if (!links || !links.every(isPinVideoUrl)) throw new PullError(PULL_FAILED);
  const master = isMasterPlaylist(text);
  if (!master && !isFinishedPlaylist(text)) throw new PullError(PULL_FAILED);
  return { links, master };
}

/** Checks a pin's stream before ffmpeg reads it. A playlist of segments: every address it names
 *  must be on v1.pinimg.com, and it must be finished. A master: every address it names is a playlist (ffmpeg opens each as
 *  one, whatever its ending), so each is fetched and checked the same way, at most 24, and none
 *  may be a master itself. Anything else is PULL_FAILED. ffmpeg then reads the stream itself. */
export async function vetPinStream(href: string, fetchImpl: typeof fetch): Promise<void> {
  const top = await vettedPlaylist(href, fetchImpl);
  if (!top.master) return;
  if (top.links.length > MAX_VARIANT_PLAYLISTS) throw new PullError(PULL_FAILED);
  for (const variant of top.links) {
    if ((await vettedPlaylist(variant, fetchImpl)).master) throw new PullError(PULL_FAILED);
  }
}
