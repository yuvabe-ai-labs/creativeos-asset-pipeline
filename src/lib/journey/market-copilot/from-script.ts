import "server-only";
import { insertCopilotMessages } from "@/lib/db/copilot-messages";
import type { ClientRow } from "@/lib/db/types";
import { JobLockedError } from "@/lib/jobs/types";
import { ensureOpening } from "@/lib/journey/thread/opening";
import { ONBOARDING } from "@/lib/journey/thread/schema";
import { MARKET_BRANDS_KIND } from "./constants";
import { SEARCHING_LINE } from "./context";
import { startMarketJob } from "./start";

// D532 — research asked for inside a script goes to the market research agent: into the client's
// onboarding thread, as the person's question and a list of brands focused on it, reviewed on the
// Market research tab like any other. A script keeps no research of its own. The search itself is
// the market-brands job (D614), the same one the onboarding chat starts; this only asks for it.
// Run after the script's reply has gone; never throws into the script turn.

const RUNNING = "Market research is already running for this client. Ask me again once it has finished.";

export async function askMarketResearch(
  input: { client: Pick<ClientRow, "id" | "name" | "slug" | "org_id" | "kb_status">; userId: string | null; scriptTitle: string; question: string },
  deps: { start?: typeof startMarketJob } = {},
): Promise<void> {
  const start = deps.start ?? startMarketJob;
  const { client, question } = input;
  await ensureOpening(client as ClientRow);
  // The question first, so the thread shows what was asked while the search runs.
  await insertCopilotMessages(client.id, ONBOARDING, input.userId, [{ role: "user", content: `From ${input.scriptTitle}: ${question}` }]);
  try {
    await start({ client, userId: input.userId, kind: MARKET_BRANDS_KIND, input: { focus: question, from: "script" }, phase: SEARCHING_LINE });
  } catch (e) {
    // Said under the question, so it is never left without an answer.
    const content = e instanceof JobLockedError ? RUNNING : e instanceof Error ? e.message : String(e);
    await insertCopilotMessages(client.id, ONBOARDING, null, [{ role: "assistant", content, suggestions: [] }]);
  }
}
