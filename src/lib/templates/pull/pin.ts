// A Pinterest pin link is the only address the app will fetch for a concept's video (spec §4). Pure: it only
// decides whether a link may be used; it never fetches.

/** Pinterest's own registered domains. A country domain missing from this list is added here. */
export const PINTEREST_DOMAINS = [
  "pinterest.com", "pinterest.co.uk", "pinterest.ca", "pinterest.de", "pinterest.fr", "pinterest.es", "pinterest.it",
  "pinterest.pt", "pinterest.se", "pinterest.ch", "pinterest.at", "pinterest.dk", "pinterest.ie", "pinterest.nz",
  "pinterest.ph", "pinterest.jp", "pinterest.co.kr", "pinterest.com.au", "pinterest.com.mx",
] as const;
const SHORT_HOST = "pin.it";
const PIN_PATH = /^\/pin\/[A-Za-z0-9_-]+/;

const isPinterestDomain = (host: string) => PINTEREST_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));

/** True for pin.it exactly, or a Pinterest domain from the list or a subdomain of one. */
export function isPinterestHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === SHORT_HOST || isPinterestDomain(host);
}

/** The link as a URL when it is a public pin link (https, no port, no login in it, a Pinterest host or pin.it), else null. */
export function parsePinUrl(input: string): URL | null {
  let url: URL;
  try { url = new URL(input.trim()); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port !== "") return null;
  const host = url.hostname.toLowerCase();
  if (host === SHORT_HOST) return url;
  if (!isPinterestDomain(host) || !PIN_PATH.test(url.pathname)) return null;
  return url;
}
