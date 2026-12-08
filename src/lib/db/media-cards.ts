// A picture's name and description, kept once per picture URL (D619, migration 0112).
import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";
import { GENERATED_IMAGE_TYPES } from "@/lib/nodes/image-node-types";

/** The node types whose picture can carry a card: uploads, sketches and generated images. */
const PICTURE_NODE_TYPES = ["file", "draw", ...GENERATED_IMAGE_TYPES];

export const CARD_KINDS = ["person", "product", "place", "storyboard", "logo", "style", "scene"] as const;
export type CardKind = (typeof CARD_KINDS)[number];
export type PictureCard = { kind: CardKind; name: string; about: string };

type CardRow = { url: string; kind: CardKind; name: string; about: string };

export async function listMediaCards(urls: string[]): Promise<Map<string, PictureCard>> {
  const out = new Map<string, PictureCard>();
  if (urls.length === 0) return out;
  const supabase = createServerSupabase();
  const { data, error } = await supabase.from("media_cards").select("url, kind, name, about").in("url", urls);
  if (error) throw error;
  for (const row of (data ?? []) as CardRow[]) out.set(row.url, { kind: row.kind, name: row.name, about: row.about });
  return out;
}

export async function saveMediaCards(rows: Array<{ url: string; card: PictureCard; model: string }>): Promise<void> {
  if (rows.length === 0) return;
  const supabase = createServerSupabase();
  const { error } = await supabase.from("media_cards").upsert(
    rows.map((r) => ({ url: r.url, kind: r.card.kind, name: r.card.name, about: r.card.about, model: r.model })),
    { onConflict: "url" },
  );
  if (error) throw error;
}

/** D620 — what a picture is called when nobody named it: its card's kind and name, by URL. */
export type PictureName = { kind: CardKind; name: string };

/**
 * D620 — the card names of a canvas's own pictures (uploads, sketches, generated images), by URL.
 * Two queries for the whole canvas, however many nodes it has: its picture nodes with only their
 * URL fields, then their cards. The URLs come from the canvas's rows, never from the caller.
 */
export async function listCanvasPictureNames(canvasId: string): Promise<Record<string, PictureName>> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("nodes")
    .select("type, file_url:data->>fileUrl, active:node_versions!nodes_active_version_fk(output)")
    .eq("canvas_id", canvasId)
    .in("type", PICTURE_NODE_TYPES);
  if (error) throw error;
  type Row = { type: string; file_url: string | null; active: { output: unknown } | { output: unknown }[] | null };
  const urls = new Set<string>();
  for (const row of (data ?? []) as unknown as Row[]) {
    const active = Array.isArray(row.active) ? row.active[0] : row.active;
    const url = row.type === "file" || row.type === "draw" ? row.file_url : typeof active?.output === "string" ? active.output : null;
    if (url) urls.add(url);
  }
  const cards = await listMediaCards([...urls]);
  return Object.fromEntries([...cards].map(([url, c]) => [url, { kind: c.kind, name: c.name }]));
}
