// trigger/market-brands.ts
// Searches the web for brands a client should watch on Instagram, and puts them in the client's
// copilot thread as a list to review (D530 step 1, D614). Started from the onboarding copilot, or by
// research handed over from a script (D532).
//
// Every @/lib import is dynamic — those modules carry `import "server-only"`, a Next.js sentinel
// Trigger.dev's separate build must not evaluate statically (see reconcile-stuck-generations.ts).
import { task, logger } from "@trigger.dev/sdk";

export const marketBrandsTask = task({
  id: "market-brands",
  // One gpt-5 + web_search call: usually 1–3 minutes, with room for a slow one.
  maxDuration: 600,
  // runMarketBrands records every failure on the job row; a retry would search and pay again.
  retry: { maxAttempts: 1 },
  run: async (payload: { jobId: string }) => {
    const { runMarketBrands } = await import("@/lib/journey/market-copilot/search");
    const result = await runMarketBrands(payload.jobId);
    logger.info("market-brands finished", { ...payload, ...result });
  },
});
