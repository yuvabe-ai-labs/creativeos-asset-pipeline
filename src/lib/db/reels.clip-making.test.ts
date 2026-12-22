import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ runs: vi.fn(), found: vi.fn() }));
vi.mock("@/lib/db/generations", () => ({ latestReelVideoRuns: m.runs }));
vi.mock("@/lib/db/profiles", () => ({ resolveDisplayNames: vi.fn() }));
vi.mock("@/lib/db/versions", () => ({ listReelVersions: vi.fn() }));
vi.mock("@/lib/supabase/server", () => {
  const chain: Record<string, unknown> = {};
  for (const k of ["from", "select", "eq", "is"]) chain[k] = () => chain;
  chain.maybeSingle = () => m.found();
  return { createServerSupabase: () => chain };
});

import { reelClipMaking } from "./reels";

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const running = (startedAt: string) => new Map([["r1", { id: "g1", reel_id: "r1", status: "running", created_at: startedAt }]]);

beforeEach(() => {
  vi.clearAllMocks();
  m.found.mockResolvedValue({ data: { id: "r1" }, error: null });
});

describe("reelClipMaking", () => {
  it("locks the board while a clip run is running", async () => {
    m.runs.mockResolvedValue(running(ago(10)));
    expect(await reelClipMaking("c1", "r1")).toBe(true);
  });
  it("does not lock the board for a run still running 71 minutes after it started: that clip has stopped", async () => {
    m.runs.mockResolvedValue(running(ago(71)));
    expect(await reelClipMaking("c1", "r1")).toBe(false);
  });
  it("is null for a reel that is not this brand's", async () => {
    m.found.mockResolvedValue({ data: null, error: null });
    m.runs.mockResolvedValue(new Map());
    expect(await reelClipMaking("c1", "r1")).toBeNull();
  });
});
