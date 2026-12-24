import { POST_DATE_ITEM_ID } from "./fill-to-final";
import { askedBefore } from "./brief";
import type { AnswerGroup, GenerateState, OpenItem } from "./schema";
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
export function answersMessage(groups: readonly { itemId: string; label: string }[], picks: Readonly<Record<string, string>>): string {
  return groups.flatMap((g) => (picks[g.itemId] ? [`${g.label}: ${picks[g.itemId]}`] : [])).join("\n");
}

/** One answer on screen. With `fill`, choosing it puts that text in the message box for the person
 *  to finish; it is never a pick. */
export type AnswerOption = { label: string; fill?: string };
export type AnswerGroupView = { itemId: string; label: string; options: AnswerOption[] };

/** D612 — a post date is the person's to give: beside the dates proposed, a way to type another. */
const GIVE_DATE: AnswerOption = { label: "I'll give a date", fill: "Post date: " };

/** The answers under the copilot's newest reply at Generate: the groups it stored (looking back no
 *  further than the person's last message), less any whose item has been settled since. The post
 *  date always has a way to type one, and is asked even when the copilot proposed nothing for it,
 *  when it is the first thing open; once in a thread (D712). */
export function answerGroupsFor(state: GenerateState): AnswerGroupView[] {
  const { script } = state;
  if (script.stage !== "generate" || !script.doc) return [];
  let stored: AnswerGroup[] = [];
  const lastUser = state.messages.findLastIndex((m) => m.role === "user");
  for (let i = state.messages.length - 1; i >= 0; i--) {
    const m = state.messages[i];
    if (m.role === "user") break;
    if (m.answers?.length) { stored = m.answers; break; }
  }
  const groups: AnswerGroupView[] = stillOpen(stored, state.openItems)
    .map((g) => ({ itemId: g.itemId, label: g.label, options: g.options.map((label) => ({ label })) }));
  const first = state.openItems[0];
  const date = groups.find((g) => g.itemId === POST_DATE_ITEM_ID);
  if (date) date.options.push(GIVE_DATE);
  else if (first?.id === POST_DATE_ITEM_ID && !askedBefore(first, state.messages.slice(0, lastUser + 1))) groups.unshift({ itemId: first.id, label: first.label, options: [GIVE_DATE] });
  return groups;
}
