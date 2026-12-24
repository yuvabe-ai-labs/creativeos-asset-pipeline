import "server-only";
import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import { readUpTo } from "@/lib/templates/pull/fetch";

// A GET for an address that came from a web page (D685): a product page a person pasted, or a
// picture that page names. Such an address can point anywhere, so it is only ever requested when it
// is https and every address its host resolves to is a public one, and that is checked again at
// every redirect. Nothing here trusts the page.

export class NotPublicError extends Error {
  constructor(href: string) {
    super(`Not a public https address: ${href.slice(0, 200)}`);
    this.name = "NotPublicError";
  }
}

/** Every address a host resolves to. */
export type Lookup = (host: string) => Promise<string[]>;

const MAX_REDIRECTS = 3;
const systemLookup: Lookup = async (host) => (await dnsLookup(host, { all: true })).map((a) => a.address);

function publicV4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
  if (a === 169 && b === 254) return false; // link-local, cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
  return true;
}

/** An IPv6 address as eight 16-bit numbers, or null when it is not one. */
function v6Groups(ip: string): number[] | null {
  let text = ip;
  const dotted = text.match(/(\d+\.\d+\.\d+\.\d+)$/); // an IPv4 tail, as in ::ffff:10.0.0.1
  if (dotted) {
    if (isIP(dotted[1]) !== 4) return null;
    const [a, b, c, d] = dotted[1].split(".").map(Number);
    text = `${text.slice(0, -dotted[1].length)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head, tail, extra] = text.split("::");
  if (extra !== undefined) return null;
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const fill = tail === undefined ? 0 : 8 - left.length - right.length;
  if (fill < 0 || (tail === undefined && left.length !== 8)) return null;
  const groups = [...left, ...Array<string>(fill).fill("0"), ...right].map((g) => parseInt(g, 16));
  return groups.length === 8 && groups.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? groups : null;
}

/** Whether an IP address is one on the open internet: not this machine, not a private network, not
 *  a link-local or metadata address, not multicast. Anything that is not an IP address is not public. */
export function isPublicAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return publicV4(ip);
  if (kind !== 6) return false;
  const g = v6Groups(ip);
  if (!g) return false;
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return publicV4(`${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`); // IPv4-mapped
  if (g.slice(0, 7).every((x) => x === 0)) return false; // :: and ::1
  if ((g[0] & 0xfe00) === 0xfc00) return false; // fc00::/7, private
  if ((g[0] & 0xffc0) === 0xfe80) return false; // fe80::/10, link-local
  if ((g[0] & 0xff00) === 0xff00) return false; // multicast
  return true;
}

/** The address as a URL, only when it is https and its host is public. */
async function vetted(href: string, lookup: Lookup): Promise<URL> {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    throw new NotPublicError(href);
  }
  if (url.protocol !== "https:" || url.username || url.password) throw new NotPublicError(href);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : await lookup(host).catch(() => []);
  if (addresses.length === 0 || !addresses.every(isPublicAddress)) throw new NotPublicError(href);
  return url;
}

/**
 * GETs `href` and returns its body, at most `maxBytes` of it (more than that throws). Redirects are
 * followed by hand, at most three, each new address vetted before it is asked for. Throws
 * NotPublicError for an address that must not be requested, and an Error for anything else that
 * goes wrong (a timeout, an answer that is not ok, a body over the limit).
 */
export async function fetchPublic(href: string, opts: {
  fetchImpl?: typeof fetch; lookup?: Lookup; maxBytes: number; timeoutMs: number; headers?: Record<string, string>;
}): Promise<{ bytes: Buffer; contentType: string; url: string }> {
  const { fetchImpl = fetch, lookup = systemLookup, maxBytes, timeoutMs, headers } = opts;
  let next = href;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const url = await vetted(next, lookup);
    const res = await fetchImpl(url.toString(), { redirect: "manual", headers, signal: AbortSignal.timeout(timeoutMs) });
    const location = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (location) {
      await res.body?.cancel().catch(() => {});
      next = new URL(location, url).toString();
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new Error(`HTTP ${res.status} from ${url.hostname}`);
    }
    const { bytes, over } = await readUpTo(res, maxBytes);
    if (over) throw new Error(`More than ${maxBytes} bytes from ${url.hostname}`);
    return { bytes, contentType: (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase(), url: url.toString() };
  }
  throw new Error(`Too many redirects from ${href.slice(0, 200)}`);
}
