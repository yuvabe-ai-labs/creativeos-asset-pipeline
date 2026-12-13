// D619 — the cards one write needs: one read for all, the missing ones written in parallel, saved.
import "server-only";
import { listMediaCards, saveMediaCards, type PictureCard } from "@/lib/db/media-cards";
import { CARD_MODEL, writeCard, type CardContext } from "./card";
import type { RecordFor } from "@/lib/generations/record-for";

export type EnsureDeps = {
  list?: typeof listMediaCards;
  write?: typeof writeCard;
  save?: typeof saveMediaCards;
};

export async function ensureCards(
  pictures: Array<{ url: string; ctx: CardContext }>,
  recordFor?: RecordFor,
  deps: EnsureDeps = {},
): Promise<Map<string, PictureCard>> {
  const list = deps.list ?? listMediaCards;
  const write = deps.write ?? writeCard;
  const save = deps.save ?? saveMediaCards;

  const byUrl = new Map<string, CardContext>();
  for (const p of pictures) if (!byUrl.has(p.url)) byUrl.set(p.url, p.ctx);
  const urls = [...byUrl.keys()];

  let cards = new Map<string, PictureCard>();
  try {
    cards = await list(urls);
  } catch (e) {
    console.error("[picture-card]", "read failed", e instanceof Error ? e.message : e);
  }

  const missing = urls.filter((u) => !cards.has(u));
  const written = await Promise.all(missing.map(async (u) => ({ url: u, card: await write(u, byUrl.get(u)!, recordFor) })));
  const fresh = written.filter((w): w is { url: string; card: PictureCard } => w.card !== null);
  for (const w of fresh) cards.set(w.url, w.card);

  try {
    await save(fresh.map((w) => ({ ...w, model: CARD_MODEL })));
  } catch (e) {
    console.error("[picture-card]", "save failed", e instanceof Error ? e.message : e);
  }
  return cards;
}
