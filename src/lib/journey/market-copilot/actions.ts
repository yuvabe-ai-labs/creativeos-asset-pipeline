import "server-only";
import { claimCopilotCard } from "@/lib/db/copilot-messages";
import { JobLockedError } from "@/lib/jobs/types";
import { MARKET_BRANDS_KIND, MARKET_DRAFT_KIND, type MarketJobKind } from "./constants";
import { SEARCHING_LINE, type MarketActions } from "./context";
import { confirmBrands, startMarketJob, type MarketBrandsInput, type MarketDraftInput } from "./start";

// The market tools' actions for one onboarding turn (D530): each is the same server function the
// Market research panel's buttons reach. Each throws a sentence for the person when it cannot act,
// which the model then says in its own words.

const MOVED = "That list was confirmed or replaced a moment ago, so nothing was fetched.";
const RUNNING = "Market research is already running. Wait for it to finish.";
const NONE_KEPT = "Every brand on the list is switched off. Keep at least one first.";
export const DRAFTING_LINE = "Reading the posts…";

export function marketActions(input: {
  client: { id: string; org_id: string };
  userId: string | null;
}): MarketActions {
  const { client, userId } = input;
  /** Starts one market job; another live market job of this client is said as RUNNING. */
  const start = async (kind: MarketJobKind, jobInput: MarketBrandsInput | MarketDraftInput, phase: string) => {
    try {
      await startMarketJob({ client, userId, kind, input: jobInput, phase });
    } catch (e) {
      if (e instanceof JobLockedError) throw new Error(RUNNING);
      throw e;
    }
  };
  return {
    // D614: the search runs in the background; its list lands in the thread when it is done.
    startSearch: (focus) => start(MARKET_BRANDS_KIND, { focus, from: "chat" }, SEARCHING_LINE),
    updateBrands: async (messageId, card) => (await claimCopilotCard(client.id, messageId, "brands", "pending", card)) !== null,
    startFetch: async (messageId, card) => {
      const result = await confirmBrands({ client, userId, messageId, card });
      if (result.status === "moved") throw new Error(MOVED);
      if (result.status === "running") throw new Error(RUNNING);
      if (result.status === "none") throw new Error(NONE_KEPT);
    },
    startDraft: (focus) => start(MARKET_DRAFT_KIND, { focus }, DRAFTING_LINE),
  };
}
