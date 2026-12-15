import type { Avatar } from "@/lib/avatars/schema";

// D626 — Make real: a storyboard sketch redrawn as a real picture from the pictures it was drawn
// from. Those are recorded on the sketch's own first version (storyboardVersionInputs), so nothing
// has to be wired: the server reads them back, and the browser only names them for the operator.

/** The house style a panel sends for its drawing style only (a fixed file per style version). */
const HOUSE_STYLE_FILE = /\/house-style-v\d+\.jpg(?:[?#]|$)/;
export const isHouseStyleUrl = (url: string): boolean => HOUSE_STYLE_FILE.test(url);

/** The pictures a storyboard version was drawn from, in order: its recorded references without
 *  the house style. Empty for anything that is not a storyboard sketch: D630 — a panel drawn real
 *  sent no house style, and is real already. */
export function drawnFromUrls(inputs: Record<string, unknown> | null | undefined): string[] {
  if (!inputs || inputs.source !== "storyboard" || !Array.isArray(inputs.referenceImageUrls)) return [];
  const all = inputs.referenceImageUrls.filter((u): u is string => typeof u === "string" && u.length > 0);
  if (!all.some(isHouseStyleUrl)) return [];
  const urls = all.filter((u) => !isHouseStyleUrl(u));
  return [...new Set(urls)];
}

/** What Make real asks for, before the operator changes it. */
export const MAKE_REAL_INSTRUCTION = "the same framing, pose and moment as this frame, as a real photograph";

/** One person, product or place the sketch was drawn from: the picture shown, and every recorded
 *  picture of it (an avatar's four views, a product's angles), which is what is sent. */
export type DrawnFromItem = {
  id: string;
  label: string;
  kind: "avatar" | "product" | "location" | "picture";
  url: string;
  urls: string[];
};

type CanvasNodeLike = { id: string; type?: string; data: unknown };

/** The id a drawn-from item has in the rail and the references, apart from every canvas node id. */
export const drawnFromId = (n: number) => `drawn-from:${n}`;
export const isDrawnFromId = (id: string) => id.startsWith("drawn-from:");

function avatarUrls(a: Avatar): string[] {
  const views = a.sheetViews ? Object.values(a.sheetViews).flatMap((v) => (v?.url ? [v.url] : [])) : [];
  return [a.front?.url, a.sheet?.url, ...views].filter((u): u is string => Boolean(u));
}

/** Names each recorded picture by what it shows, from the client's avatars and the canvas's script
 *  pictures (Product and Location nodes, a generated plate's Composite). Pictures of one avatar or
 *  one product are one item; a picture nothing matches is listed on its own. */
export function drawnFromItems(urls: string[], ctx: { avatars: Avatar[]; nodes: CanvasNodeLike[] }): DrawnFromItem[] {
  type Known = { key: string; label: string; kind: DrawnFromItem["kind"]; urls: Set<string> };
  const known: Known[] = [];
  for (const a of ctx.avatars) known.push({ key: `avatar:${a.id}`, label: a.name, kind: "avatar", urls: new Set(avatarUrls(a)) });
  for (const n of ctx.nodes) {
    const d = (n.data ?? {}) as Record<string, unknown>;
    if (n.type === "product") {
      const images = Array.isArray(d.images) ? (d.images as Array<{ url?: unknown }>).flatMap((i) => (typeof i.url === "string" ? [i.url] : [])) : [];
      known.push({ key: `product:${String(d.productId ?? n.id)}`, label: String(d.name ?? "Product"), kind: "product", urls: new Set(images) });
    } else if (n.type === "location") {
      const url = (d.image as { url?: unknown } | null | undefined)?.url;
      known.push({ key: `location:${String(d.locationId ?? n.id)}`, label: String(d.name ?? "Location"), kind: "location", urls: new Set(typeof url === "string" ? [url] : []) });
    } else if (n.type === "composite" && (d.scriptAsset as { kind?: unknown } | undefined)?.kind === "location") {
      const tag = d.scriptAsset as { id?: unknown; name?: unknown };
      const url = typeof d.parsed === "string" ? d.parsed : null;
      known.push({ key: `location:${String(tag.id ?? n.id)}`, label: String(tag.name ?? "Location"), kind: "location", urls: new Set(url ? [url] : []) });
    }
  }

  const items: DrawnFromItem[] = [];
  const byKey = new Map<string, DrawnFromItem>();
  for (const url of urls) {
    const match = known.find((k) => k.urls.has(url));
    const key = match ? match.key : `picture:${url}`;
    const found = byKey.get(key);
    if (found) {
      found.urls.push(url);
      continue;
    }
    const item: DrawnFromItem = {
      id: drawnFromId(items.length),
      label: match ? match.label : `Picture ${items.length + 1}`,
      kind: match ? match.kind : "picture",
      url,
      urls: [url],
    };
    byKey.set(key, item);
    items.push(item);
  }
  return items;
}

/** The urls the operator kept ticked, as the server checks them: only ones the sketch was drawn from. */
export function keptDrawnFrom(recorded: string[], asked: unknown): string[] {
  if (!Array.isArray(asked)) return recorded;
  const wanted = new Set(asked.filter((u): u is string => typeof u === "string"));
  return recorded.filter((u) => wanted.has(u));
}

/** "S3 · PRODUCT INTRODUCTION — storyboard" once it is real: "— still". Any other title is kept. */
export function stillTitle(title: string): string {
  return title.replace(/— storyboard$/, "— still");
}
