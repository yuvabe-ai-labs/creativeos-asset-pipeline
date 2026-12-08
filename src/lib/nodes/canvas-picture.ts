import { isGeneratedImageType } from "./image-node-types";
import { normalizeTitle, titleFromFilename } from "./title";
import type { LocationNodeData, ProductNodeData } from "@/lib/scripts/asset-nodes";

/**
 * The picture a canvas node shows, as an input row's `fileUrl` / `fileKind`: a File or Sketch its
 * own upload, a generated image its active output (hydrated into `data.parsed`, D19), and a
 * script's Product or Location (D450) its packshot or plate. Every node that lists its inputs reads
 * this, so a new picture-carrying node is one case here, not one in every node file: products and
 * locations were missing from all of them, and their previews read "no preview".
 */
export function canvasPicture(
  type: string | null | undefined,
  data: Record<string, unknown>,
): { fileUrl?: string; fileKind?: string } {
  if (type === "file" || type === "draw") {
    return { fileUrl: data.fileUrl as string | undefined, fileKind: data.fileKind as string | undefined };
  }
  if (isGeneratedImageType(type)) {
    return typeof data.parsed === "string" && data.parsed ? { fileUrl: data.parsed, fileKind: "image" } : { fileKind: "image" };
  }
  if (type === "product") {
    const url = (data as Partial<ProductNodeData>).images?.[0]?.url;
    return url ? { fileUrl: url, fileKind: "image" } : {};
  }
  if (type === "location") {
    const url = (data as Partial<LocationNodeData>).image?.url;
    return url ? { fileUrl: url, fileKind: "image" } : {};
  }
  return {};
}

/** A canvas node's own name for an input row: its title, or a Product / Location's name. */
export function canvasNodeName(data: Record<string, unknown>): string | undefined {
  const title = typeof data.title === "string" ? data.title.trim() : "";
  if (title) return title;
  const name = typeof data.name === "string" ? data.name.trim() : "";
  return name || undefined;
}

/** D620 — a picture's card name as shown: an unnamed person reads "Unnamed person". */
export function cardDisplayName(card: { kind: string; name: string } | undefined): string | undefined {
  if (!card?.name.trim()) return undefined;
  return card.kind === "person" && card.name === "unnamed person" ? "Unnamed person" : card.name;
}

/**
 * D620 — the title an uploaded picture takes from its card: only when its title is empty or still
 * the one made from the file name, never over a typed one, and never "Unnamed person" (an unnamed
 * person keeps an empty title, so the node invites a name). Null when the title stays.
 */
export function titleFromCard(
  current: { title?: string; filename?: string },
  card: { kind: string; name: string } | undefined,
): string | null {
  if (!card || (card.kind === "person" && card.name === "unnamed person")) return null;
  const title = normalizeTitle(current.title ?? "");
  const filename = current.filename ?? "";
  const auto = !title || (!!filename && (title === titleFromFilename(filename) || title === normalizeTitle(filename)));
  const name = cardDisplayName(card);
  return auto && name && name !== title ? name : null;
}

/**
 * D620 — what an input row calls a canvas node: the name someone gave it, else its picture's card
 * name, else its type. `cardOf` reads the canvas's picture names (usePictureName); it never fetches.
 */
export function inputRowLabel(
  type: string | null | undefined,
  data: Record<string, unknown>,
  typeLabel: string,
  cardOf?: (url: string | undefined) => { kind: string; name: string } | undefined,
): string {
  return canvasNodeName(data) || cardDisplayName(cardOf?.(canvasPicture(type, data).fileUrl)) || typeLabel;
}

type PreviewRow = { nodeId: string; label: string; type: string; text: string; fileUrl?: string; fileKind?: string; useLlm?: boolean };
type RailRow = { id: string; label: string; type: string; fileUrl?: string; fileKind?: string };

/**
 * The read-only preview of the rail item `selected`: the server's resolved row (compile-preview)
 * when it has one, else the canvas row's own picture, so an input the server's answer does not
 * carry yet (it predates the wire, or failed) still shows its image instead of "no preview".
 * Null when neither has anything to show.
 */
export function selectedInputPreview(
  connected: readonly PreviewRow[],
  upstream: readonly RailRow[],
  selected: string,
): PreviewRow | null {
  const server = connected.find((c) => c.nodeId === selected);
  if (server) return server;
  const canvas = upstream.find((u) => u.id === selected);
  if (!canvas?.fileUrl) return null;
  return { nodeId: canvas.id, label: canvas.label, type: canvas.type, text: "", fileUrl: canvas.fileUrl, fileKind: canvas.fileKind };
}
