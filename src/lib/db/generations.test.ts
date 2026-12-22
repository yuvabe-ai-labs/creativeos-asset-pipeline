import { describe, it, expect, vi, beforeEach } from "vitest";

const insert = vi.fn();
const mockFrom = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: () => ({ from: mockFrom }),
}));
vi.mock("./credit-transactions", () => ({ getReservationAmounts: vi.fn() }));

import { failStaleReelVideo, getAvatarGeneration, hasRunningGeneration, insertGeneration, isReelVideoBusy } from "./generations";
import { IMAGE_RUN_MAX_AGE_MS } from "@/lib/image-gen/constants";
import { CLIP_STOPPED, CLIP_STUCK_MS } from "@/lib/reels/constants";

beforeEach(() => {
  mockFrom.mockReset();
  insert.mockReset();
  insert.mockReturnValue({ select: () => ({ single: async () => ({ data: { id: "g1" }, error: null }) }) });
  mockFrom.mockReturnValue({ insert });
});

describe("insertGeneration", () => {
  it("sends no script_id for a generation a script does not own, so it works before migration 0053 (review finding 2)", async () => {
    await insertGeneration({ avatarId: "a1", orgId: "org-1", type: "image" });
    expect(insert.mock.calls[0][0]).not.toHaveProperty("script_id");
  });

  it("writes a script-owned row for a storyboard panel (D338)", async () => {
    await insertGeneration({ scriptId: "s1", orgId: "org-1", type: "image" });
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ node_id: null, avatar_id: null, script_id: "s1" }));
  });

  it("writes an avatar-owned row with no node", async () => {
    await insertGeneration({ avatarId: "a1", orgId: "org-1", clientId: "c1", type: "image" });
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ node_id: null, avatar_id: "a1", client_id: "c1", type: "image" }),
    );
  });

  it("still writes a node-owned row with no avatar", async () => {
    await insertGeneration({ nodeId: "n1", orgId: "org-1", type: "image" });
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ node_id: "n1", avatar_id: null }));
  });

  it("writes a reel-owned row for a rough sketch, with no other owner (D691)", async () => {
    await insertGeneration({ reelId: "r1", orgId: "org-1", type: "image" });
    const row = insert.mock.calls[0][0];
    expect(row).toMatchObject({ node_id: null, avatar_id: null, reel_id: "r1" });
    expect(row).not.toHaveProperty("script_id");
  });

  it("sends no reel_id for a generation a reel does not own, so it works before migration 0127", async () => {
    await insertGeneration({ avatarId: "a1", orgId: "org-1", type: "image" });
    expect(insert.mock.calls[0][0]).not.toHaveProperty("reel_id");
  });

  it("refuses a generation owned by nothing", async () => {
    await expect(insertGeneration({ orgId: "org-1", type: "image" })).rejects.toThrow(/node or an avatar/);
    expect(insert).not.toHaveBeenCalled();
  });
});

describe("hasRunningGeneration (D366)", () => {
  it("counts a running row unless it is an image run older than the max age, which is stuck", async () => {
    const calls: Record<string, unknown[]> = {};
    const chain: Record<string, unknown> = {};
    for (const k of ["select", "eq", "or"]) {
      chain[k] = (...a: unknown[]) => {
        (calls[k] ??= []).push(a);
        return chain;
      };
    }
    chain.limit = async () => ({ data: [], error: null });
    mockFrom.mockReturnValue(chain);

    const now = Date.parse("2026-10-13T12:00:00.000Z");
    await expect(hasRunningGeneration("n1", now)).resolves.toBe(false);
    const cutoff = new Date(now - IMAGE_RUN_MAX_AGE_MS).toISOString();
    expect(calls.eq).toEqual([["node_id", "n1"], ["status", "running"]]);
    expect(calls.or).toEqual([[`type.neq.image,created_at.gte.${cutoff}`]]);
  });
});

describe("getAvatarGeneration", () => {
  it("resolves null for a malformed id without querying", async () => {
    mockFrom.mockReset();
    await expect(getAvatarGeneration("a1", "abc")).resolves.toBeNull();
    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe("a reel's video run (D702)", () => {
  it("knows the insert refused because a clip is already being made, and no other error", () => {
    const busy = { code: "23505", message: 'duplicate key value violates unique constraint "generations_one_reel_video_running"' };
    expect(isReelVideoBusy(busy)).toBe(true);
    expect(isReelVideoBusy({ code: "23505", message: 'duplicate key value violates unique constraint "generations_pkey"' })).toBe(false);
    expect(isReelVideoBusy({ code: "42501", message: "generations_one_reel_video_running" })).toBe(false);
    expect(isReelVideoBusy(new Error("boom"))).toBe(false);
    expect(isReelVideoBusy(null)).toBe(false);
  });

  // A stand-in for the one write: it fails only the rows the filters let through.
  function stubRuns(startedMinutesAgo: number, now: number) {
    const filters: Record<string, unknown> = {};
    let patch: Record<string, unknown> = {};
    const chain: Record<string, unknown> = {
      update: (v: Record<string, unknown>) => { patch = v; return chain; },
      eq: (col: string, v: unknown) => { filters[col] = v; return chain; },
      lt: (col: string, v: string) => { filters[`${col}<`] = v; return chain; },
      select: async () => {
        const startedAt = new Date(now - startedMinutesAgo * 60_000).toISOString();
        const stale = startedAt < (filters["created_at<"] as string);
        return { data: stale ? [{ id: "g1", org_id: "org-1" }] : [], error: null };
      },
    };
    mockFrom.mockReturnValue(chain);
    return { filters, patch: () => patch };
  }

  it("fails a run started 71 minutes ago, saying why, and returns what the caller refunds", async () => {
    const now = Date.parse("2026-12-22T12:00:00.000Z");
    const run = stubRuns(71, now);
    await expect(failStaleReelVideo("r1", now)).resolves.toEqual({ generationId: "g1", orgId: "org-1" });
    expect(run.filters).toMatchObject({ reel_id: "r1", type: "video", status: "running", "created_at<": new Date(now - CLIP_STUCK_MS).toISOString() });
    expect(run.patch()).toMatchObject({ status: "failed", error: CLIP_STOPPED });
  });

  it("leaves a run started 69 minutes ago", async () => {
    const now = Date.parse("2026-12-22T12:00:00.000Z");
    stubRuns(69, now);
    await expect(failStaleReelVideo("r1", now)).resolves.toBeNull();
  });
});
