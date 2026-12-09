// D619 — the attached pictures as the writer sees them: a handle each, and a label that is what the
// canvas knows, else the picture's card (marked auto), else its file name or kind.
import type { PictureSource } from "@/lib/nodes/resolve-inputs";
import type { PictureCard, CardKind } from "@/lib/db/media-cards";
import { historyLabel, type PictureHistory } from "./history";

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
  /** The card's kind when the label came from a card, else null. */
  cardKind: CardKind | null;
  /** D620 — the card's own name ("unnamed person" for a person), else null: what the canvas shows. */
  cardName: string | null;
};

export const CANVAS_KNOWN: ReadonlySet<PictureSource> = new Set<PictureSource>([
  "avatar", "avatar-sheet", "product", "product-angle", "location", "storyboard", "still",
]);
export const needsCard = (source: PictureSource) => !CANVAS_KNOWN.has(source);

const HANDLE_MAX = 32;

// The name part of a handle: cut to fit, then trimmed, so it never ends in a hyphen. A suffix
// (`-sheet`, `-angle`) is added after the cut, so it always survives whole.
const handleFor = (name: string, suffix = "") => {
  const head = name.toLowerCase().replace(/\.(png|jpe?g|webp|gif)$/i, "").replace(/[^a-z0-9]+/g, "-")
    .slice(0, HANDLE_MAX - suffix.length).replace(/^-+|-+$/g, "");
  return `${head || "picture"}${suffix}`;
};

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
  pictures: Array<{ id: string; url: string; source: PictureSource; name: string | null; history?: PictureHistory | null }>,
  cards: Map<string, PictureCard>,
): RosterEntry[] {
  // Handles given out so far: a suffixed or repeated handle never lands on one already taken.
  const taken = new Set<string>();
  const unique = (base: string) => {
    let handle = base;
    for (let n = 2; taken.has(handle); n++) handle = `${base}-${n}`;
    taken.add(handle);
    return handle;
  };
  return pictures.map((p) => {
    // A blank or whitespace-only name is missing everywhere below.
    const name = p.name?.trim() ? p.name : null;
    const card = needsCard(p.source) ? cards.get(p.url) : undefined;
    // D620 — a person is named by the operator's words: the card's name (kept only when the
    // generation prompt carries it), else the one avatar the picture was made from.
    const avatar = p.history?.avatars.length === 1 ? p.history.avatars[0] : null;
    const personName = card?.kind === "person"
      ? (card.name !== "unnamed person" ? card.name : avatar)
      : null;
    const unnamedPerson = card?.kind === "person" && !personName;
    let label: string;
    let handle: string;
    let displayName: string;
    let cardKind: CardKind | null = null;
    if (!needsCard(p.source)) {
      const shown = name ?? FALLBACK[p.source];
      label = canvasLabel(p.source, shown);
      const suffix = p.source === "avatar-sheet" ? "-sheet" : p.source === "product-angle" ? "-angle" : "";
      handle = handleFor(shown, suffix);
      displayName = shown;
    } else if (card) {
      cardKind = card.kind;
      // D622 — a generated picture of several frames is a render made for a shot, not a sketch: it
      // reads "frame sheet", so the writer never takes it for a storyboard sketch it must not list.
      label = unnamedPerson
        ? `person · unnamed (auto: ${card.about})`
        : personName
          ? `person · ${personName}${personName === avatar && card.name === "unnamed person" ? ` (made from the avatar ${personName})` : ""} (auto: ${card.about})`
          : `${p.source === "generated" && card.kind === "storyboard" ? "frame sheet" : card.kind} · ${card.name} (auto: ${card.about})`;
      handle = handleFor(unnamedPerson ? "unnamed person" : personName ?? card.name);
      displayName = unnamedPerson ? (name ?? "unnamed person") : personName ?? card.name;
    } else if (p.source === "upload" && name) {
      label = `upload · ${name} (nothing else is known about it)`;
      handle = handleFor(name);
      displayName = name;
    } else {
      label = `${FALLBACK[p.source]} · ${name ?? "untitled"}`;
      handle = handleFor(name ?? FALLBACK[p.source]);
      displayName = name ?? FALLBACK[p.source];
    }
    label += historyLabel(p.history);
    return {
      id: p.id, url: p.url, source: p.source, label, unnamedPerson, displayName, cardKind, cardName: card?.name ?? null,
      handle: unique(handle),
      group: p.id.split(":")[0],
    };
  });
}

export const rosterLine = (e: RosterEntry, index: number) => `Reference image ${index + 1} · ref: ${e.handle} · ${e.label}`;
