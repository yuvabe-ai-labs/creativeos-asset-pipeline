// A Pinterest pin link is the only address the app will fetch for a concept's video (spec §4). Pure: it only
// decides whether a link may be used, and reads a page already fetched; it never fetches.

import { LIMITS, type ConceptSource } from "../schema";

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

// ── What a pin's page says (spec §4) ──────────────────────────────────────────────────────

/** The only host a pin's video is ever taken from. */
export const PIN_VIDEO_HOST = "v1.pinimg.com";
const VIDEO_LINK = /https:\/\/v1\.pinimg\.com\/videos\/[A-Za-z0-9/_.-]+?\.(?:mp4|m3u8)/g;
const fileId = (href: string) => (href.split("/").pop() ?? "").replace(/\.(mp4|m3u8)$/, "").replace(/_.*$/, "");

/** The pin's own video addresses on the page: the 720p file (else an mp4 that is not hevc) and the
 *  stream. The page also lists related pins' videos, so only addresses with the id of the first
 *  video found are kept. Pure. */
export function pinVideoLinks(html: string): { mp4: string | null; stream: string | null } {
  const text = html.replace(/\\u002F/gi, "/").replace(/\\\//g, "/");
  const found = [...text.matchAll(VIDEO_LINK)].map((m) => m[0]);
  if (found.length === 0) return { mp4: null, stream: null };
  const id = fileId(found[0]);
  const own = found.filter((href) => fileId(href) === id);
  const mp4s = own.filter((href) => href.endsWith(".mp4"));
  return {
    mp4: mp4s.find((href) => href.includes("/720p/")) ?? mp4s.find((href) => !href.includes("hevc")) ?? null,
    stream: own.find((href) => href.includes("/hls/") && href.endsWith(".m3u8")) ?? null,
  };
}

// A playlist is read by ffmpeg more loosely than any parser here could match form by form, so the
// pull refuses any playlist that is not plainly well-formed (spec §4). A refused stream ends as
// PULL_FAILED and the admin uploads the video instead.

/** A control character other than \n, or \r not followed by \n, or DEL. */
const BAD_CONTROL = /[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F]|\r(?!\n)/;
/** What a raw link may never contain: whitespace, \ @ " ' < > | ^ ` { }, or anything outside ASCII. */
const BAD_LINK_CHAR = /[\s\\@"'<>|^`{}]|[^\x00-\x7F]/;
const HAS_SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/;
const PIN_VIDEO_PREFIX = "https://v1.pinimg.com/";

/** A raw link as ffmpeg would read it: plain ASCII, and either on v1.pinimg.com exactly or a plain relative path. */
function plainLink(link: string): boolean {
  if (!link || BAD_LINK_CHAR.test(link)) return false;
  if (HAS_SCHEME.test(link)) return link.startsWith(PIN_VIDEO_PREFIX);
  if (link.startsWith("//")) return false;
  const slash = link.indexOf("/");
  return !(slash < 0 ? link : link.slice(0, slash)).includes(":");
}

/** Every address a stream playlist names (each link line, and each `URI="…"` in a tag line),
 *  resolved against the playlist's own address. Null — refuse the playlist — unless it is plainly
 *  well-formed: no control characters but line breaks, no indented lines, every URI attribute
 *  exactly `URI="…"`, and every raw link plain (see plainLink). Pure. */
export function playlistLinks(text: string, base: string): string[] | null {
  const body = text.startsWith("﻿") ? text.slice(1) : text;
  if (BAD_CONTROL.test(body)) return null;
  const raw: string[] = [];
  for (const line of body.split(/\r?\n/)) {
    if (!line) continue;
    if (/^\s/.test(line)) return null;
    if (!line.startsWith("#")) {
      raw.push(line);
      continue;
    }
    const attributes = line.match(/URI\s*=/gi)?.length ?? 0;
    const quoted = [...line.matchAll(/URI="([^"]*)"/g)].map((m) => m[1]);
    if (quoted.length !== attributes) return null;
    raw.push(...quoted);
  }
  const links: string[] = [];
  for (const link of raw) {
    if (!plainLink(link)) return null;
    try {
      links.push(new URL(link, base).href);
    } catch {
      return null;
    }
  }
  return links;
}

/** Whether a playlist is a master: it names variant streams or renditions, each a playlist of its own. */
export function isMasterPlaylist(text: string): boolean {
  return /^#EXT-X-(?:STREAM-INF|I-FRAME-STREAM-INF|MEDIA):/m.test(text);
}

/** Whether a playlist of segments is finished: one of its lines is exactly `#EXT-X-ENDLIST`. ffmpeg
 *  loads an unfinished one again and again, and the text it loads later is never checked here. */
export function isFinishedPlaylist(text: string): boolean {
  return text.split(/\r?\n/).includes("#EXT-X-ENDLIST");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? whole;
    const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
  });
}

/** The `content` of the first `<meta>` whose property or name is `key`, whatever the attribute order. */
function metaContent(html: string, key: string): string | null {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attr = (name: string) => new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag);
    const named = attr("property") ?? attr("name");
    if ((named?.[1] ?? named?.[2])?.toLowerCase() !== key) continue;
    const content = attr("content");
    return content ? (content[1] ?? content[2] ?? "") : null;
  }
  return null;
}

const clean = (s: string | null | undefined, max: number) => decodeEntities(s ?? "").replace(/\s+/g, " ").trim().slice(0, max).trim();

/** Where a pulled video came from, in the pin's own words: decoded, and each cut to its limit. Pure. */
export function pinSource(html: string, url: string): ConceptSource {
  const title = metaContent(html, "og:title") ?? /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1];
  const description = metaContent(html, "og:description") ?? metaContent(html, "description");
  const by = metaContent(html, "pinterestapp:pinner") ?? metaContent(html, "og:site_name");
  return { url, by: clean(by, LIMITS.sourceBy), title: clean(title, LIMITS.sourceTitle), description: clean(description, LIMITS.sourceDescription) };
}
