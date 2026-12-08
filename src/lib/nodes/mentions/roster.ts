// D619 — the attached pictures as the writer sees them: a handle each, and a label that is what the
// canvas knows, else the picture's card (marked auto), else its file name or kind.
import type { PictureSource } from "@/lib/nodes/resolve-inputs";
import type { PictureCard } from "@/lib/db/media-cards";

export type RosterEntry = {
  /** The upstream row id the stored chip points at (`@[Label](id)`). */
  id: string;
  url: string;
  handle: string;
  label: string;
  source: PictureSource;
  /** Pictures of one thing share a group: an avatar's front and sheet, a product's angles. */
  group: string;
  /** A person known only from a card: never linked to a personal name. */
  unnamedPerson: boolean;
  /** The chip's label name: the canvas name, else the card name, else the file name. */
  displayName: string;
};

export const CANVAS_KNOWN: ReadonlySet<PictureSource> = new Set<PictureSource>([
  "avatar", "avatar-sheet", "product", "product-angle", "location", "storyboard", "still",
]);
export const needsCard = (source: PictureSource) => !CANVAS_KNOWN.has(source);

const slug = (s: string) =>
  s.toLowerCase().replace(/\.(png|jpe?g|webp|gif)$/i, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32);

function canvasLabel(source: PictureSource, name: string): string {
  switch (source) {
    case "avatar": return `person · ${name} (avatar)`;
    case "avatar-sheet": return `person · ${name} (avatar profile sheet: the same person as ${name})`;
    case "product": return `product · ${name}`;
    case "product-angle": return `product · ${name} (another angle of the same product)`;
    case "location": return `location · ${name}`;
    case "storyboard": return `storyboard sketch · ${name}`;
    case "still": return `approved still of a shot · ${name}`;
    default: return name;
  }
}

const FALLBACK: Record<PictureSource, string> = {
  avatar: "person", "avatar-sheet": "person", product: "product", "product-angle": "product", location: "location",
  storyboard: "storyboard sketch", still: "approved still of a shot", generated: "generated picture", sketch: "sketch", upload: "upload",
};

export function buildRoster(
  pictures: Array<{ id: string; url: string; source: PictureSource; name: string | null }>,
  cards: Map<string, PictureCard>,
): RosterEntry[] {
  const used = new Map<string, number>();
  return pictures.map((p) => {
    const card = needsCard(p.source) ? cards.get(p.url) : undefined;
    const unnamedPerson = card?.kind === "person";
    let label: string;
    let handleBase: string;
    let displayName: string;
    if (!needsCard(p.source)) {
      const name = p.name ?? FALLBACK[p.source];
      label = canvasLabel(p.source, name);
      handleBase = p.source === "avatar-sheet" ? `${name} sheet` : p.source === "product-angle" ? `${name} angle` : name;
      displayName = name;
    } else if (card) {
      label = unnamedPerson ? `person · unnamed (auto: ${card.about})` : `${card.kind} · ${card.name} (auto: ${card.about})`;
      handleBase = unnamedPerson ? "unnamed person" : card.name;
      displayName = unnamedPerson ? (p.name ?? "unnamed person") : card.name;
    } else if (p.source === "upload" && p.name) {
      label = `upload · ${p.name} (nothing else is known about it)`;
      handleBase = p.name;
      displayName = p.name;
    } else {
      label = `${FALLBACK[p.source]} · ${p.name ?? "untitled"}`;
      handleBase = p.name ?? FALLBACK[p.source];
      displayName = p.name ?? FALLBACK[p.source];
    }
    const base = slug(handleBase) || "picture";
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    return {
      id: p.id, url: p.url, source: p.source, label, unnamedPerson, displayName,
      handle: n === 1 ? base : `${base}-${n}`,
      group: p.id.split(":")[0],
    };
  });
}

export const rosterLine = (e: RosterEntry, index: number) => `Reference image ${index + 1} · ref: ${e.handle} · ${e.label}`;
