import "server-only";
import { getBrandDetails } from "@/lib/db/brand-kit";
import { getClientById } from "@/lib/db/clients";
import { claimCopilotCard, insertCopilotMessages, listCopilotMessages } from "@/lib/db/copilot-messages";
import { getActiveKBVersion } from "@/lib/db/kb";
import { describeError } from "@/lib/describe-error";
import { failJob, getJob, startJob, succeedJob } from "@/lib/jobs/db";
import { sayJobFailed } from "@/lib/journey/kb-copilot/job-failed";
import { ensureOpening } from "@/lib/journey/thread/opening";
import { ONBOARDING, type BrandsCard } from "@/lib/journey/thread/schema";
import type { TraceableBrandKB } from "@/lib/kb/schema";
import { renderKbText } from "@/lib/scripts/copilot/prompt-context";
import { findBrands as webFindBrands, normalizeHandle } from "./brands";
import { knownHandles, pendingBrands, SEARCHING_LINE } from "./context";
import type { MarketBrandsInput } from "./start";

// One market-brands run (D530 step 1, D614): the web search for brands to look at, in the
// background because one gpt-5 + web_search call runs past the copilot turn route's limit. Its
// list lands in the onboarding thread as a brands card to review; nothing is fetched from here.
// Paid work: the task never retries (a retry would search and pay again).

const INTRO: Record<MarketBrandsInput["from"], string> = {
  chat: "Here are brands to look at. Switch off any you don't want, or tell me who to add. Nothing is fetched until you confirm.",
  script: "Here are brands to look at for that. Switch off any you don't want, then fetch their posts.",
};
const NONE_FOUND: Record<MarketBrandsInput["from"], string> = {
  chat: "I could not find brands with Instagram handles I could confirm. Tell me which brands you watch.",
  script: "I could not find brands with Instagram handles I could confirm for that. Tell me which brands to look at.",
};

export async function runMarketBrands(
  jobId: string,
  deps: { findBrands?: typeof webFindBrands } = {},
): Promise<{ brands: number }> {
  const find = deps.findBrands ?? webFindBrands;
  const job = await getJob<MarketBrandsInput>(jobId);
  if (!job?.client_id) return { brands: 0 };
  const clientId = job.client_id;
  const { focus, from } = job.input;

  try {
    await startJob(jobId, SEARCHING_LINE);
    const [client, stored, version, details] = await Promise.all([
      getClientById(clientId),
      listCopilotMessages(clientId, ONBOARDING),
      getActiveKBVersion(clientId),
      getBrandDetails(clientId),
    ]);
    if (!client) throw new Error("The client no longer exists.");

    const brands = await find(
      {
        clientName: client.name,
        kbText: version ? renderKbText(version.output as unknown as TraceableBrandKB) : "",
        ownHandle: details.instagram ? normalizeHandle(details.instagram) : null,
        focus,
        known: knownHandles(stored),
      },
      { recordFor: { orgId: job.org_id, clientId, userId: job.created_by } },
    );

    await ensureOpening(client);
    if (brands.length === 0) {
      await insertCopilotMessages(clientId, ONBOARDING, null, [{ role: "assistant", content: NONE_FOUND[from], suggestions: [] }]);
      await succeedJob(jobId, { brands: 0 });
      return { brands: 0 };
    }
    const card: BrandsCard = { kind: "brands", status: "pending", focus, brands, jobId: null };
    await insertCopilotMessages(clientId, ONBOARDING, null, [
      { role: "assistant", content: INTRO[from], suggestions: [] },
      { role: "assistant", content: "", card, suggestions: [] },
    ]);
    // A new list replaces the one still waiting (as in the chat): only after the new one is stored.
    const replaced = pendingBrands(stored);
    if (replaced) await claimCopilotCard(clientId, replaced.messageId, "brands", "pending", { ...replaced.card, status: "stale" });
    await succeedJob(jobId, { brands: brands.length });
    return { brands: brands.length };
  } catch (e) {
    console.error("[market-brands] failed", { jobId, error: describeError(e) });
    await failJob(jobId, e instanceof Error ? e.message : String(e));
    // Said once in the thread, where it happened (D518).
    await sayJobFailed({ client_id: clientId, kind: "market-brands", input: job.input });
    return { brands: 0 };
  }
}
