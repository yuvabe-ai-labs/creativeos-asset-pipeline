// A picture's name and description, kept once per picture URL (D619, migration 0112).
import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";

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
