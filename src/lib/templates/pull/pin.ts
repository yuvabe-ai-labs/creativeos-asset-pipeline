// A Pinterest pin link is the only address the app will fetch for a concept's video (spec §4). Pure: it only
// decides whether a link may be used; it never fetches.

const PINTEREST_HOST = /^(?:[a-z0-9-]+\.)*pinterest\.[a-z]+(?:\.[a-z]+)?$/;
const PIN_PATH = /^\/pin\/[A-Za-z0-9_-]+/;

/** The link as a URL when it is a public pin link (https, no login in it, a Pinterest host or pin.it), else null. */
export function parsePinUrl(input: string): URL | null {
  let url: URL;
  try { url = new URL(input.trim()); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (host === "pin.it") return url;
  if (!PINTEREST_HOST.test(host) || !PIN_PATH.test(url.pathname)) return null;
  return url;
}
