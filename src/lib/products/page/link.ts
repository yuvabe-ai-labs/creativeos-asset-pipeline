// The product page link a person pastes on Add product (D682). Pure: the field and the route both ask.

export const LINK_PROBLEM = "Paste the link to the product's page.";
const LINK_MAX = 2000;

/** The link as it will be read (trimmed, without its #fragment), or null when it is not a web
 *  address a shop page could have: http or https, a host with a dot, no sign-in part, and not
 *  absurdly long. Whether the address is safe to request is checked again where it is requested. */
export function cleanProductLink(raw: string): string | null {
  const text = raw.trim();
  if (!text || text.length > LINK_MAX) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || !url.hostname.includes(".")) return null;
  url.hash = "";
  return url.toString();
}
