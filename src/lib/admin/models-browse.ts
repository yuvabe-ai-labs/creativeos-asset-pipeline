// The models browser ("Models – browse"): the kinds down the left with their counts, the open kind's
// models in picker order beside them, and a search over every model. Pure and client-safe: the
// browser works it out again whenever the kind or the search changes.
import type { PickerModel } from "./model-page";
import { LIST_GROUPS, kindRank, type ListGroup, type ModelListRow } from "./models-list";

/** The kinds column: each kind, then Retired, which holds retired models of every kind. */
export const BROWSE_GROUPS = [...LIST_GROUPS, "Retired"] as const;
export type BrowseGroup = (typeof BROWSE_GROUPS)[number];

export const browseGroupOf = (r: Pick<ModelListRow, "group" | "status">): BrowseGroup => (r.status === "retired" ? "Retired" : r.group);

/** In the picker agencies see: live, and passing its check. */
export const inPicker = (r: ModelListRow): boolean => r.status === "live" && !r.broken;

/** The search: name, provider or kind, any case. */
export function matchesQuery(r: ModelListRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || `${r.label} ${r.provider} ${r.group}`.toLowerCase().includes(q);
}

const off = (r: ModelListRow) => (inPicker(r) ? 0 : 1);
const groupIndex = (r: ModelListRow) => LIST_GROUPS.indexOf(r.group);
/** Picker order: what agencies can't pick (hidden, draft) last, then each stored kind's saved order. */
const byPicker = (a: ModelListRow, b: ModelListRow) => off(a) - off(b) || kindRank(a.kind) - kindRank(b.kind) || a.order - b.order;

/** How many models each kind holds. */
export function browseCounts(rows: readonly ModelListRow[]): Record<BrowseGroup, number> {
  const counts = Object.fromEntries(BROWSE_GROUPS.map((g) => [g, 0])) as Record<BrowseGroup, number>;
  for (const r of rows) counts[browseGroupOf(r)]++;
  return counts;
}

/** The middle column: the kind's models in picker order, or with a search, every match, by kind. */
export function browseRows(rows: readonly ModelListRow[], group: BrowseGroup, query: string): ModelListRow[] {
  if (query.trim()) {
    const live = (r: ModelListRow) => (r.status === "retired" ? 1 : 0);
    return rows.filter((r) => matchesQuery(r, query)).sort((a, b) => live(a) - live(b) || groupIndex(a) - groupIndex(b) || byPicker(a, b));
  }
  const list = rows.filter((r) => browseGroupOf(r) === group);
  return group === "Retired" ? list.sort((a, b) => groupIndex(a) - groupIndex(b) || byPicker(a, b)) : list.sort(byPicker);
}

/** The model Models opens on: the first in picker order of the first kind that has one, retired last. */
export function firstModelId(rows: readonly ModelListRow[]): string | null {
  for (const g of BROWSE_GROUPS) {
    const first = browseRows(rows, g, "")[0];
    if (first) return first.id;
  }
  return null;
}

export type Totals = { runs: number; costUsd: number };

export function monthTotals(rows: readonly ModelListRow[]): Totals {
  return { runs: rows.reduce((a, r) => a + (r.month?.runs ?? 0), 0), costUsd: rows.reduce((a, r) => a + (r.month?.costUsd ?? 0), 0) };
}

/**
 * The pickers a kind's "Picker order" opens: one per stored kind with more than one live model,
 * each holding every model of that kind (the order the server saves covers them all), in picker order.
 */
export function groupPickers(rows: readonly ModelListRow[], group: ListGroup): PickerModel[][] {
  const kinds = [...new Set(rows.filter((r) => r.group === group).map((r) => r.kind))].sort((a, b) => kindRank(a) - kindRank(b));
  return kinds.flatMap((kind) => {
    const same = rows.filter((r) => r.kind === kind).sort((a, b) => a.order - b.order);
    if (same.filter(inPicker).length < 2) return [];
    return [same.map((r) => ({ id: r.id, label: r.label, kind, status: r.status, broken: r.broken }))];
  });
}
