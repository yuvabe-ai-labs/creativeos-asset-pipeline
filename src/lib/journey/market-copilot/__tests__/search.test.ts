import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/jobs/db", () => ({ getJob: vi.fn(), startJob: vi.fn(), succeedJob: vi.fn(), failJob: vi.fn() }));
vi.mock("@/lib/db/copilot-messages", () => ({ insertCopilotMessages: vi.fn(), listCopilotMessages: vi.fn(), claimCopilotCard: vi.fn() }));
vi.mock("@/lib/db/clients", () => ({ getClientById: vi.fn() }));
vi.mock("@/lib/db/kb", () => ({ getActiveKBVersion: vi.fn() }));
vi.mock("@/lib/db/brand-kit", () => ({ getBrandDetails: vi.fn() }));
vi.mock("@/lib/journey/thread/opening", () => ({ ensureOpening: vi.fn() }));
vi.mock("@/lib/journey/kb-copilot/job-failed", () => ({ sayJobFailed: vi.fn() }));

import { failJob, getJob, startJob, succeedJob } from "@/lib/jobs/db";
import { claimCopilotCard, insertCopilotMessages, listCopilotMessages } from "@/lib/db/copilot-messages";
import { getClientById } from "@/lib/db/clients";
import { getActiveKBVersion } from "@/lib/db/kb";
import { getBrandDetails } from "@/lib/db/brand-kit";
import { sayJobFailed } from "@/lib/journey/kb-copilot/job-failed";
import type { BrandsCard } from "@/lib/journey/thread/schema";
import { runMarketBrands } from "../search";

// D614: the brand search (D530 step 1) runs as a background job; its list lands in the thread.

const brands = [{ handle: "minimalist", name: "Minimalist", why: "w", group: "direct" as const, keep: true }];
const findBrands = vi.fn();
const job = (from: "chat" | "script", focus: string | null = null) =>
  ({ id: "j1", org_id: "o1", client_id: "c1", created_by: "u1", input: { focus, from } }) as never;
const run = () => runMarketBrands("j1", { findBrands });
const inserted = () => vi.mocked(insertCopilotMessages).mock.calls.map((c) => c[3]).flat();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getJob).mockResolvedValue(job("chat"));
  vi.mocked(getClientById).mockResolvedValue({ id: "c1", name: "Nike" } as never);
  vi.mocked(listCopilotMessages).mockResolvedValue([]);
  vi.mocked(getActiveKBVersion).mockResolvedValue(null);
  vi.mocked(getBrandDetails).mockResolvedValue({ instagram: "@Nike" } as never);
  findBrands.mockResolvedValue(brands);
});

describe("runMarketBrands", () => {
  it("searches with the client's details, and puts the list in the thread as a card to review", async () => {
    vi.mocked(getJob).mockResolvedValue(job("chat", "running shoes"));
    expect(await run()).toEqual({ brands: 1 });
    expect(startJob).toHaveBeenCalledWith("j1", "Searching the web for brands…");
    expect(findBrands).toHaveBeenCalledWith(
      expect.objectContaining({ clientName: "Nike", ownHandle: "nike", focus: "running shoes", known: [] }),
      { recordFor: { orgId: "o1", clientId: "c1", userId: "u1" } },
    );
    const rows = inserted();
    expect(rows[0].content).toMatch(/Nothing is fetched until you confirm/);
    expect(rows[1].card as BrandsCard).toEqual({ kind: "brands", status: "pending", focus: "running shoes", brands, jobId: null });
    expect(succeedJob).toHaveBeenCalledWith("j1", { brands: 1 });
    expect(failJob).not.toHaveBeenCalled();
  });

  it("words the list for research handed over from a script", async () => {
    vi.mocked(getJob).mockResolvedValue(job("script", "monsoon"));
    await run();
    expect(inserted()[0].content).toMatch(/for that/);
  });

  it("leaves out brands already proposed, and makes a list still waiting stale", async () => {
    const older: BrandsCard = { kind: "brands", status: "pending", focus: null, jobId: null, brands: [{ ...brands[0], handle: "sleepyowl" }] };
    vi.mocked(listCopilotMessages).mockResolvedValue([{ id: "m0", role: "assistant", content: "", card: older, attachments: [], suggestions: [], createdAt: "" }]);
    await run();
    expect(findBrands.mock.calls[0][0].known).toEqual(["sleepyowl"]);
    expect(claimCopilotCard).toHaveBeenCalledWith("c1", "m0", "brands", "pending", { ...older, status: "stale" });
  });

  it("says so in the thread when the search found nobody, and the job still succeeds", async () => {
    findBrands.mockResolvedValue([]);
    expect(await run()).toEqual({ brands: 0 });
    const rows = inserted();
    expect(rows).toHaveLength(1);
    expect(rows[0].content).toMatch(/could not find brands/i);
    expect(succeedJob).toHaveBeenCalledWith("j1", { brands: 0 });
  });

  it("fails the job and says so once in the thread when the search throws, with no card", async () => {
    findBrands.mockRejectedValue(new Error("OpenAI is down"));
    expect(await run()).toEqual({ brands: 0 });
    expect(failJob).toHaveBeenCalledWith("j1", "OpenAI is down");
    expect(sayJobFailed).toHaveBeenCalledWith({ client_id: "c1", kind: "market-brands", input: { focus: null, from: "chat" } });
    expect(inserted()).toEqual([]);
    expect(succeedJob).not.toHaveBeenCalled();
  });

  it("does nothing for a job with no client", async () => {
    vi.mocked(getJob).mockResolvedValue(null);
    expect(await run()).toEqual({ brands: 0 });
    expect(findBrands).not.toHaveBeenCalled();
  });
});
