// An Instagram reel or post link is the other address the app will get a concept's video from
// (D741). Pure: it only decides whether a link or a video address may be used; it never fetches.
// Instagram gives a signed-out page no video, so the video's address comes from the paid provider
// call the market archive already makes (fetchPostMedia), not from the page.

import { LIMITS, type ConceptSource } from "../schema";

const HOSTS = new Set(["instagram.com", "www.instagram.com"]);
/** `/reel/<code>`, `/reels/<code>`, `/p/<code>`, `/tv/<code>`, and the share shape that puts the
 *  account first (`/<account>/reel/<code>`). Nothing may follow the code, so a browse page
 *  (`/reels/`, `/reels/audio/…`), a story or a profile never matches. */
const POST_PATH = /^\/(?:[A-Za-z0-9._]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)\/?$/;

/** The post's own address when the link is a public reel or post link (https, no port, no login in
 *  it, instagram.com), else null. What comes back is built from the post's code alone: the share
 *  tracking and the account name a pasted link carries are dropped. */
export function parseInstagramUrl(input: string): URL | null {
  let url: URL;
  try { url = new URL(input.trim()); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port !== "") return null;
  if (!HOSTS.has(url.hostname.toLowerCase())) return null;
  const found = POST_PATH.exec(url.pathname);
  if (!found) return null;
  const kind = found[1] === "reel" || found[1] === "reels" ? "reel" : "p";
  return new URL(`https://www.instagram.com/${kind}/${found[2]}/`);
}

/** Instagram serves a post's video from many hosts, all under these two domains. */
const VIDEO_DOMAINS = ["cdninstagram.com", "fbcdn.net"] as const;

/** A video the pull may download: https, no login, no port, a host under one of Instagram's video domains. */
export function isInstagramVideoUrl(href: string): boolean {
  try {
    const url = new URL(href);
    if (url.protocol !== "https:" || url.username || url.password || url.port !== "") return false;
    const host = url.hostname.toLowerCase();
    return VIDEO_DOMAINS.some((d) => host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

const cut = (s: string | null | undefined, max: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max).trim();

/** Where a pulled video came from, in the post's own words: who posted it and its caption, each cut
 *  to its limit. A post has no title. Pure. */
export function instagramSource(post: { ownerUsername?: string; caption?: string }, url: string): ConceptSource {
  return { url, by: cut(post.ownerUsername, LIMITS.sourceBy), title: "", description: cut(post.caption, LIMITS.sourceDescription) };
}
