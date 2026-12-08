// D619 — a picture's kind, short name and one-line description, written by one vision call.
// Tested on 38 real production pictures: 2.6 s median, 2.8 s average.
import "server-only";
import { createOpenAI } from "@/lib/openai/server";
import { CARD_KINDS, type PictureCard } from "@/lib/db/media-cards";
import { openAiCost, recordAfterResponse, type RecordFor } from "@/lib/generations/record-for";

export const CARD_MODEL = "gpt-6-luna";
/** A card call that takes longer is given up on: a missing card never holds a write for long. */
const CARD_TIMEOUT_MS = 15000;
export type CardContext = { filename?: string; prompt?: string };

export const CARD_SYSTEM = `You label one picture for a video team that picks reference pictures.
kind: person (one person on their own, or the same person from several angles, with no action or setting that matters), product (an object or packshot, or one product from several angles), place (a location with no main subject), storyboard (sketch panels), logo (a brand mark), style (kept for colour or light only), scene (a full scene: people doing something somewhere, or with things around them).
name: 2 to 5 words. Use a brand or model name only when it is readable in the picture or given in the context. A person gets a personal name only when the generation prompt in the context names that person in so many words; otherwise write "unnamed person". Never guess a name from a face.
about: at most 15 words on what tells it apart (colour, model, outfit, material, framing, setting).`;

export const CARD_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "name", "about"],
  properties: {
    kind: { type: "string", enum: [...CARD_KINDS] },
    name: { type: "string", description: "2 to 5 words. A person is \"unnamed person\" unless the generation prompt names them." },
    about: { type: "string", description: "At most 15 words: what tells it apart." },
  },
} as const;

export function cardHint(ctx: CardContext): string {
  const lines = [
    ctx.filename ? `File name: ${ctx.filename}` : "",
    ctx.prompt ? `It was generated from this prompt: ${ctx.prompt.slice(0, 600)}` : "",
  ].filter(Boolean);
  return lines.join("\n") || "No other context.";
}

/** A whole-word, any-case match of `name` in `text`. */
const namedIn = (text: string, name: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "iu").test(text);

export function parseCard(raw: unknown, ctx: CardContext = {}): PictureCard | null {
  if (!raw || typeof raw !== "object") return null;
  const { kind, name, about } = raw as Record<string, unknown>;
  if (typeof kind !== "string" || !(CARD_KINDS as readonly string[]).includes(kind)) return null;
  if (typeof name !== "string" || !name.trim() || typeof about !== "string" || !about.trim()) return null;
  // The prompt says it; code makes sure of it. A person keeps a name only when the operator's own
  // generation prompt carries it: a name read off a face is how a wrong face gets linked (D619, D620).
  const named = kind === "person" && !/unnamed/i.test(name) && !!ctx.prompt && namedIn(ctx.prompt, name.trim());
  const cleanName = kind === "person" && !named ? "unnamed person" : name.trim().slice(0, 60);
  return { kind: kind as PictureCard["kind"], name: cleanName, about: about.trim().slice(0, 160) };
}

/** One card call. Null on any failure: a missing card never fails the write that wanted it. */
export async function writeCard(url: string, ctx: CardContext, recordFor?: RecordFor): Promise<PictureCard | null> {
  try {
    const openai = createOpenAI({ maxRetries: 1 });
    const r = await openai.chat.completions.create({
      model: CARD_MODEL,
      response_format: { type: "json_schema", json_schema: { name: "picture_card", schema: CARD_SCHEMA as unknown as Record<string, unknown>, strict: true } },
      messages: [
        { role: "system", content: CARD_SYSTEM },
        { role: "user", content: [{ type: "text", text: cardHint(ctx) }, { type: "image_url", image_url: { url, detail: "low" } }] },
      ],
    }, { timeout: CARD_TIMEOUT_MS });
    recordAfterResponse(openAiCost(recordFor, "image_analysis", CARD_MODEL, r.usage, "chat"));
    return parseCard(JSON.parse(r.choices[0]?.message?.content ?? "null"), ctx);
  } catch (e) {
    console.error("[picture-card]", url.slice(-60), e instanceof Error ? e.message : e);
    return null;
  }
}
