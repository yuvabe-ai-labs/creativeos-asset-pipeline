import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/copilot-messages", () => ({ insertCopilotMessages: vi.fn() }));
vi.mock("@/lib/journey/thread/opening", () => ({ ensureOpening: vi.fn() }));
vi.mock("../start", () => ({ startMarketJob: vi.fn() }));

import { insertCopilotMessages } from "@/lib/db/copilot-messages";
import { JobLockedError } from "@/lib/jobs/types";
import { askMarketResearch } from "../from-script";

// D532: research asked for inside a script goes to the market research agent, in the onboarding
// thread. D614: the search itself is the market-brands job, the one the onboarding chat starts.

const client = { id: "c1", name: "Tamarind & Tide", slug: "tt", org_id: "o1", kb_status: "ready" } as never;
const start = vi.fn();
const ask = () => askMarketResearch({ client, userId: "u1", scriptTitle: "Reel 4 · Monsoon ritual", question: "what competitors post for monsoon" }, { start });

beforeEach(() => {
  vi.resetAllMocks();
  start.mockResolvedValue("j1");
});

describe("askMarketResearch", () => {
  it("puts the question in the onboarding thread, then starts the brand search focused on it", async () => {
    await ask();
    expect(vi.mocked(insertCopilotMessages).mock.calls).toEqual([
      ["c1", "onboarding", "u1", [{ role: "user", content: "From Reel 4 · Monsoon ritual: what competitors post for monsoon" }]],
    ]);
    expect(start).toHaveBeenCalledWith(expect.objectContaining({
      client, userId: "u1", kind: "market-brands", input: { focus: "what competitors post for monsoon", from: "script" },
    }));
  });

  it("answers the question in the thread when another market job is running", async () => {
    start.mockRejectedValue(new JobLockedError("market:c1"));
    await ask();
    const rows = vi.mocked(insertCopilotMessages).mock.calls[1][3];
    expect(rows).toEqual([expect.objectContaining({ role: "assistant", content: expect.stringMatching(/already running/i) })]);
  });

  it("says the job's own sentence when it could not start", async () => {
    start.mockRejectedValue(new Error("I could not start searching for brands. Ask me to try again."));
    await ask();
    expect(vi.mocked(insertCopilotMessages).mock.calls[1][3][0].content).toBe("I could not start searching for brands. Ask me to try again.");
  });
});
