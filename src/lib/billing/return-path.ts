// Where "Back to work" goes after paying (D600): the page that sent the owner to pay, carried as
// ?from= on the plans and Usage links. Only a path inside the app counts; anything else (another
// site, a billing page, nonsense) falls back to the clients list.

const MAX = 500;

/** A safe in-app path, or null. Never another origin ("//x", "https://x"), never a billing page. */
export function safeReturnPath(raw: string | null | undefined): string | null {
  if (!raw || raw.length > MAX || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return null;
  if (raw === "/billing" || raw.startsWith("/billing/") || raw.startsWith("/billing?")) return null;
  return raw;
}

/** `href` with the page to come back to, when there is one worth coming back to. */
export function withReturn(href: string, from: string | null | undefined): string {
  const path = safeReturnPath(from);
  if (!path || path === "/") return href;
  return `${href}${href.includes("?") ? "&" : "?"}from=${encodeURIComponent(path)}`;
}
