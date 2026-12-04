// The reads the Models layout and the model page both make, deduplicated within one render: the
// layout lists every model while the page shows one, and each would otherwise load the models, the
// month's stats and the credit settings on its own.
import "server-only";
import { cache } from "react";
import { listAdminModels, listAdminPrices, modelMonthStats } from "@/lib/db/ai-models-admin";
import { listAdminCreditSettings } from "@/lib/db/credit-settings-admin";
import { buildModelsList } from "./models-list";

export const adminModels = cache(listAdminModels);
export const adminCreditSettings = cache(listAdminCreditSettings);
/** Every model's stats for the month; a page wanting one model filters this. */
export const monthStats = cache((from: string, to: string) => modelMonthStats(from, to));

/** This month in UTC, as the stats and the "This month" box read it. */
export function monthRange(now: Date) {
  return {
    from: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString(),
    to: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString(),
  };
}

/** Every model as the browser lists it, with Needs a look and the credit settings line, built once per request. */
export const adminModelsList = cache(async () => {
  const now = new Date();
  const { from, to } = monthRange(now);
  const [models, prices, stats, creditRows] = await Promise.all([adminModels(), listAdminPrices(), monthStats(from, to), adminCreditSettings()]);
  // Models that fail their check are listed and flagged. Price and credit settings rows that fail
  // theirs are left out of the sums and flagged under Needs a look; the model and Credits pages show them.
  return {
    now,
    ...buildModelsList({
      models,
      prices: prices.flatMap((p) => (p.price ? [p.price] : [])),
      stats,
      creditSettings: creditRows.flatMap((r) => (r.settings ? [r.settings] : [])),
      brokenPriceModelIds: prices.flatMap((p) => (p.price ? [] : [p.modelId])),
      brokenCreditSettings: creditRows.some((r) => !r.settings),
      now,
    }),
  };
});
