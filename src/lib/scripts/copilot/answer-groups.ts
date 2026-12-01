import type { AnswerGroup, OpenItem } from "./schema";
import { cleanSuggestions } from "./suggestions";

// D613 — answers the copilot offers, grouped by the open item each one answers. The model writes
// them; nothing here trusts it: a group is kept only for an item that is open right now.

/** The most groups under one reply, and the most answers in one. */
export const MAX_GROUPS = 3;
export const MAX_OPTIONS = 3;

const key = (s: string) => s.trim().toLowerCase();
/** A "To confirm" item has its own one-tap chip (suggestions.ts); it is never a group. */
const groupable = (o: OpenItem) => !o.id.startsWith("confirm.");

/** What the model returned, made safe to show and store: only items open now, named by their label,
 *  no repeats, in the open list's order, at most three groups of three answers. */
export function cleanAnswerGroups(raw: unknown, open: readonly OpenItem[]): AnswerGroup[] {
  if (!Array.isArray(raw)) return [];
  const byItem = new Map<string, string[]>();
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const { item, options } = entry as { item?: unknown; options?: unknown };
    if (typeof item !== "string" || !Array.isArray(options) || byItem.has(key(item))) continue;
    byItem.set(key(item), cleanSuggestions(options).slice(0, MAX_OPTIONS));
  }
  const out: AnswerGroup[] = [];
  for (const o of open) {
    const options = groupable(o) ? byItem.get(key(o.label)) : undefined;
    if (!options?.length || out.some((g) => key(g.label) === key(o.label))) continue;
    out.push({ itemId: o.id, label: o.label, options });
    if (out.length === MAX_GROUPS) break;
  }
  return out;
}

/** The groups whose item is still open: the person may have settled one by hand since the reply. */
export function stillOpen(groups: readonly AnswerGroup[], open: readonly OpenItem[]): AnswerGroup[] {
  const ids = new Set(open.map((o) => o.id));
  return groups.filter((g) => ids.has(g.itemId));
}

/** The one message several picks become: a line each, naming the item it answers. */
export function answersMessage(groups: readonly AnswerGroup[], picks: Readonly<Record<string, string>>): string {
  return groups.flatMap((g) => (picks[g.itemId] ? [`${g.label}: ${picks[g.itemId]}`] : [])).join("\n");
}
