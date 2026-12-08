// D619 — the multishot route's mention steps: who the pictures are, and the beats with chips.
import "server-only";
import { isVisionAttachment } from "@/lib/nodes/compose-message";
import type { UpstreamPreview } from "@/lib/nodes/resolve-inputs";
import { ensureCards } from "@/lib/pictures/ensure-cards";
import { listGenerationPrompts } from "@/lib/db/versions";
import type { RecordFor } from "@/lib/generations/record-for";
import type { ModelUsage } from "@/lib/api/prompt-run";
import { buildRoster, needsCard, type RosterEntry } from "./roster";
import { placeMentions } from "./place";
import type { MentionBeat } from "./check";

type Deps = { ensure?: typeof ensureCards; prompts?: typeof listGenerationPrompts };

export async function rosterFor(upstream: UpstreamPreview[], recordFor: RecordFor, deps: Deps = {}): Promise<RosterEntry[]> {
  const ensure = deps.ensure ?? ensureCards;
  const prompts = deps.prompts ?? listGenerationPrompts;
  const pics = upstream.filter(isVisionAttachment).map((u) => ({
    id: u.nodeId,
    url: u.fileUrl!,
    versionId: u.versionId,
    source: u.picture?.source ?? "upload",
    name: u.picture?.name ?? u.name ?? null,
  }));
  const wanting = pics.filter((p) => needsCard(p.source));
  let promptOf = new Map<string, string>();
  try {
    promptOf = await prompts(wanting.filter((p) => p.source === "generated" && p.versionId).map((p) => p.versionId!));
  } catch (e) {
    console.error("[mentions]", "prompt lookup failed", e instanceof Error ? e.message : e);
  }
  const cards = wanting.length
    ? await ensure(wanting.map((p) => ({
        url: p.url,
        ctx: p.source === "upload" && p.name ? { filename: p.name } : p.versionId && promptOf.has(p.versionId) ? { prompt: promptOf.get(p.versionId)! } : {},
      })), recordFor)
    : new Map();
  return buildRoster(pics, cards);
}

export function applyMentions(beats: MentionBeat[], roster: RosterEntry[], dropped: Set<string>) {
  return beats.map((b) => ({ cutId: b.cutId, text: placeMentions(b, roster, dropped) }));
}

export function sumUsage(a: ModelUsage | null, b: ModelUsage | null): ModelUsage | null {
  if (!a) return b;
  if (!b) return a;
  const out: Record<string, unknown> = { ...b };
  for (const k of ["prompt_tokens", "completion_tokens", "total_tokens"]) {
    const x = (a as Record<string, unknown>)[k], y = (b as Record<string, unknown>)[k];
    if (typeof x === "number" || typeof y === "number") out[k] = (typeof x === "number" ? x : 0) + (typeof y === "number" ? y : 0);
  }
  for (const [group, key] of [["prompt_tokens_details", "cached_tokens"], ["completion_tokens_details", "reasoning_tokens"]] as const) {
    const ga = (a as Record<string, unknown>)[group] as Record<string, unknown> | undefined;
    const gb = (b as Record<string, unknown>)[group] as Record<string, unknown> | undefined;
    const x = ga?.[key], y = gb?.[key];
    if (typeof x === "number" || typeof y === "number") {
      out[group] = { ...(gb ?? {}), [key]: (typeof x === "number" ? x : 0) + (typeof y === "number" ? y : 0) };
    }
  }
  return out as ModelUsage;
}
