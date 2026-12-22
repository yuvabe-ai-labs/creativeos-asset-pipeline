import "server-only";
import { createOpenAI } from "@/lib/openai/server";
import { CARD_MODEL } from "@/lib/pictures/card";
import { openAiCost, recordAfterResponse, type RecordFor } from "@/lib/generations/record-for";
import { CAST_PORTRAIT_SCHEMA, CAST_PORTRAIT_SYSTEM } from "@/prompts/cast-portrait";
import { fillCastPortraits } from "@/lib/db/script-visualise";
import type { Avatar } from "@/lib/avatars/schema";

// D687 — each speaking person's look and voice: from the script when it has them, else written once
// by the picture-card model and saved on the script's cast, so every clip of the reel says the same.

export type Portrait = { look: string; voice: string };
/** A portrait call that takes longer is given up on: a missing portrait never holds a write for long. */
const PORTRAIT_TIMEOUT_MS = 15000;

export function parsePortrait(raw: unknown): Portrait | null {
  if (!raw || typeof raw !== "object") return null;
  const { look, voice } = raw as Record<string, unknown>;
  if (typeof look !== "string" || typeof voice !== "string" || !look.trim() || !voice.trim()) return null;
  return { look: look.trim().slice(0, 200), voice: voice.trim().slice(0, 300) };
}

/** A named voice's settings in words, for the portrait call. "" for a native voice or none. */
export function voiceLabelsOf(avatar: Pick<Avatar, "voice">): string {
  const v = avatar.voice;
  if (!v || v.mode !== "named") return "";
  return Object.entries(v.labels).filter(([, x]) => x?.trim()).map(([k, x]) => `${k}: ${x!.trim()}`).join(", ");
}

/** One portrait call. Null on any failure: a missing portrait never fails the write that wanted it. */
export async function writePortrait(
  args: { frontUrl: string; description: string; voiceLabels: string },
  recordFor?: RecordFor,
): Promise<Portrait | null> {
  try {
    const openai = createOpenAI({ maxRetries: 1 });
    const text = [
      args.description.trim() ? `The script says: ${args.description.trim().slice(0, 600)}` : "The script says nothing about them.",
      args.voiceLabels ? `Voice settings: ${args.voiceLabels}` : "No voice settings.",
    ].join("\n");
    const r = await openai.chat.completions.create({
      model: CARD_MODEL,
      response_format: { type: "json_schema", json_schema: { name: "cast_portrait", schema: CAST_PORTRAIT_SCHEMA as unknown as Record<string, unknown>, strict: true } },
      messages: [
        { role: "system", content: CAST_PORTRAIT_SYSTEM },
        { role: "user", content: [{ type: "text", text }, { type: "image_url", image_url: { url: args.frontUrl, detail: "low" } }] },
      ],
    }, { timeout: PORTRAIT_TIMEOUT_MS });
    recordAfterResponse(openAiCost(recordFor, "image_analysis", CARD_MODEL, r.usage, "chat"));
    return parsePortrait(JSON.parse(r.choices[0]?.message?.content ?? "null"));
  } catch (e) {
    console.error("[cast-portrait]", e instanceof Error ? e.message : e);
    return null;
  }
}

export type PortraitMember = { castId: string; description: string; look: string; voice: string; avatar: Avatar };

/** Each member's look and voice. Only what the script lacks is written, in parallel, and saved once. */
export async function castPortraits(
  args: { clientId: string; scriptId: string; members: PortraitMember[]; recordFor?: RecordFor },
  deps: { write?: typeof writePortrait; save?: typeof fillCastPortraits } = {},
): Promise<Map<string, Portrait>> {
  const write = deps.write ?? writePortrait;
  const save = deps.save ?? fillCastPortraits;
  const written = await Promise.all(args.members.map(async (m) => {
    if ((m.look && m.voice) || !m.avatar.front) return null;
    return write({ frontUrl: m.avatar.front.url, description: m.description, voiceLabels: voiceLabelsOf(m.avatar) }, args.recordFor);
  }));
  const out = new Map<string, Portrait>();
  const fill: Record<string, Portrait> = {};
  args.members.forEach((m, i) => {
    const w = written[i];
    const p = { look: m.look || w?.look || "", voice: m.voice || w?.voice || "" };
    out.set(m.castId, p);
    if (w) fill[m.castId] = p;
  });
  if (Object.keys(fill).length > 0) {
    // Saving is a bonus: a failed save only means the next write asks again.
    try {
      await save(args.clientId, args.scriptId, fill);
    } catch (e) {
      console.error("[cast-portrait] save", e instanceof Error ? e.message : e);
    }
  }
  return out;
}
