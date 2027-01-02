import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { GenerationRow } from "@/lib/db/types";

const mocks = vi.hoisted(() => ({
  getReelForRun: vi.fn(async (): Promise<unknown> => ({ reel: { id: "r1", clientId: "c1" }, orgId: "org-1", pictures: [], createdBy: "u1" })),
  insertVersion: vi.fn(async () => ({ id: "ver-1" })),
  uploadReelClip: vi.fn(async () => ({ url: "https://storage.googleapis.com/b/clients/c1/reels/r1/clips/g1.mp4", path: "p" })),
  settleFinishedVideo: vi.fn(async () => undefined),
  failAndRefund: vi.fn(async () => undefined),
  startFinish: vi.fn(async (): Promise<"started" | "wide" | "busy"> => "started"),
}));

vi.mock("@/lib/db/reels", () => ({ getReelForRun: mocks.getReelForRun }));
vi.mock("@/lib/db/versions", () => ({ insertVersion: mocks.insertVersion }));
vi.mock("@/lib/storage", () => ({ uploadReelClip: mocks.uploadReelClip }));
vi.mock("@/lib/generations/complete", () => ({
  settleFinishedVideo: mocks.settleFinishedVideo,
  isVideoSucceeded: (i: { status: string; kind?: string }) => i.status === "succeeded" && (i.kind === undefined || i.kind === "video"),
}));

import { completeReelClip, plainClipFailure } from "../complete";
import { CLIP_FAILED, CLIP_PERSON_REFUSED, CLIP_SHEET_REFUSED } from "@/lib/reels/constants";
import { SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";

const STORED = "https://storage.googleapis.com/b/clients/c1/reels/r1/clips/g1.mp4";
let generation: GenerationRow;
const deps = { failAndRefund: mocks.failAndRefund, startFinish: mocks.startFinish };
const succeeded = { generationId: "g1", status: "succeeded" as const, videoUrl: "https://provider.example/v.mp4", durationSeconds: 10 };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  generation = {
    id: "g1", node_id: null, avatar_id: null, reel_id: "r1", org_id: "org-1", client_id: "c1", type: "video",
    status: "running", provider_job_id: null, model_used: SEEDANCE_MODEL_ID,
    params_snapshot: { aspectRatio: "9:16" }, inputs_snapshot: { prompt: "p" }, output_snapshot: null,
    tokens_used: null, cost_usd: null, credits_charged: null, record_only: false, version_id: null,
    user_id: "u1", error: null, meta: null, created_at: "2026-12-22T00:00:00Z", updated_at: "2026-12-22T00:00:00Z",
  };
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("completeReelClip", () => {
  it("starts the clip's finish once it is kept and settled, with the stored clip and its shape", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(new Uint8Array([1, 2, 3])));
    generation.inputs_snapshot = { prompt: "p", clip: { shape: "16:9", seconds: 10, shots: [] } };
    await completeReelClip(generation, succeeded, deps);
    expect(mocks.startFinish).toHaveBeenCalledTimes(1);
    expect(mocks.startFinish).toHaveBeenCalledWith({ orgId: "org-1", clientId: "c1", reelId: "r1", versionId: "ver-1", clipUrl: STORED, shape: "16:9" });
    expect(mocks.startFinish.mock.invocationCallOrder[0]).toBeGreaterThan(mocks.settleFinishedVideo.mock.invocationCallOrder[0]);
  });
  it("a finish that cannot start never fails a paid clip", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(new Uint8Array([1, 2, 3])));
    mocks.startFinish.mockRejectedValueOnce(new Error("trigger is down"));
    await expect(completeReelClip(generation, succeeded, deps)).resolves.toBeUndefined();
    expect(mocks.insertVersion).toHaveBeenCalledTimes(1);
    expect(mocks.settleFinishedVideo).toHaveBeenCalledTimes(1);
    expect(mocks.failAndRefund).not.toHaveBeenCalled();
  });
  it("a clip that failed has nothing to finish", async () => {
    await completeReelClip(generation, { generationId: "g1", status: "failed", error: "provider said no" }, deps);
    expect(mocks.startFinish).not.toHaveBeenCalled();
  });
  it("stores a finished clip under the reel, writes one version owned by the reel and settles once with it", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(new Uint8Array([1, 2, 3])));
    await completeReelClip(generation, succeeded, deps);
    expect(mocks.uploadReelClip).toHaveBeenCalledWith(expect.objectContaining({ clientId: "c1", reelId: "r1", generationId: "g1", contentType: "video/mp4" }));
    expect(mocks.insertVersion).toHaveBeenCalledTimes(1);
    expect(mocks.insertVersion).toHaveBeenCalledWith({
      reelId: "r1",
      operatorUserId: "u1",
      inputsUsed: { prompt: "p" },
      paramsUsed: { aspectRatio: "9:16", durationSeconds: 10 },
      modelUsed: SEEDANCE_MODEL_ID,
      output: STORED,
    });
    expect(mocks.insertVersion).not.toHaveBeenCalledWith(expect.objectContaining({ nodeId: expect.anything() }));
    expect(mocks.settleFinishedVideo).toHaveBeenCalledTimes(1);
    expect(mocks.settleFinishedVideo).toHaveBeenCalledWith({ generation, input: succeeded, storedVideoUrl: STORED, versionId: "ver-1" });
    expect(mocks.failAndRefund).not.toHaveBeenCalled();
  });

  it("a failed clip refunds and fails with plain words, and writes no version", async () => {
    await completeReelClip(generation, { generationId: "g1", status: "failed", error: "provider 500: internal" }, deps);
    expect(mocks.failAndRefund).toHaveBeenCalledWith("g1", "org-1", CLIP_FAILED);
    expect(mocks.insertVersion).not.toHaveBeenCalled();
    expect(mocks.settleFinishedVideo).not.toHaveBeenCalled();
  });

  it("names a picture Seedance refused as a real person", async () => {
    const raw = "One of the pictures appear to show a real person, which Seedance refuses as a reference.";
    await completeReelClip(generation, { generationId: "g1", status: "failed", error: raw }, deps);
    expect(mocks.failAndRefund).toHaveBeenCalledWith("g1", "org-1", CLIP_PERSON_REFUSED);
  });

  it("says the storyboard was refused when the refused picture is the clip's sheet (D749)", async () => {
    generation.inputs_snapshot = { prompt: "p", sheet: { sent: true } };
    const raw = "Reference image #1 appear to show a real person, which Seedance refuses as a reference.";
    await completeReelClip(generation, { generationId: "g1", status: "failed", error: raw }, deps);
    expect(mocks.failAndRefund).toHaveBeenCalledWith("g1", "org-1", CLIP_SHEET_REFUSED);
  });

  it("drops and refunds a clip whose reel belongs to another agency", async () => {
    mocks.getReelForRun.mockResolvedValueOnce({ reel: { id: "r1", clientId: "c1" }, orgId: "org-2", pictures: [], createdBy: null });
    await completeReelClip(generation, succeeded, deps);
    expect(mocks.failAndRefund).toHaveBeenCalledWith("g1", "org-1", expect.stringMatching(/^Dropped:/));
    expect(mocks.insertVersion).not.toHaveBeenCalled();
    expect(mocks.settleFinishedVideo).not.toHaveBeenCalled();
  });

  it("drops and refunds a clip whose reel is gone", async () => {
    mocks.getReelForRun.mockResolvedValueOnce(null);
    await completeReelClip(generation, succeeded, deps);
    expect(mocks.failAndRefund).toHaveBeenCalledWith("g1", "org-1", expect.stringMatching(/^Dropped:/));
    expect(mocks.insertVersion).not.toHaveBeenCalled();
  });

  it("refunds and writes no version when the provider's download answers 500", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("no", { status: 500 }));
    await completeReelClip(generation, succeeded, deps);
    expect(mocks.failAndRefund).toHaveBeenCalledWith("g1", "org-1", CLIP_FAILED);
    expect(mocks.uploadReelClip).not.toHaveBeenCalled();
    expect(mocks.insertVersion).not.toHaveBeenCalled();
    expect(mocks.settleFinishedVideo).not.toHaveBeenCalled();
  });

  it("refunds and writes no version when the upload fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(new Uint8Array([1])));
    mocks.uploadReelClip.mockRejectedValueOnce(new Error("gcs down"));
    await completeReelClip(generation, succeeded, deps);
    expect(mocks.failAndRefund).toHaveBeenCalledWith("g1", "org-1", CLIP_FAILED);
    expect(mocks.insertVersion).not.toHaveBeenCalled();
  });

  it("refunds a result that is not a plain video", async () => {
    await completeReelClip(generation, { generationId: "g1", status: "succeeded", kind: "dub", videoUrl: "x", audioUrl: "y" } as never, deps);
    expect(mocks.failAndRefund).toHaveBeenCalledWith("g1", "org-1", CLIP_FAILED);
    expect(mocks.insertVersion).not.toHaveBeenCalled();
  });
});

describe("plainClipFailure", () => {
  it("keeps vendor words out of what a person reads", () => {
    expect(plainClipFailure("Failed to download video from provider: 403")).toBe(CLIP_FAILED);
    expect(plainClipFailure("x appear to show a real person, which Seedance refuses")).toBe(CLIP_PERSON_REFUSED);
  });
  it("says a refused first picture is the storyboard's, when the clip was sent one (D749)", () => {
    const seedance = (which: string) => `${which} appear to show a real person, which Seedance refuses as a reference.`;
    const fal = (index: number) => `HappyWan generation failed: fal HappyWan result failed: 422 {"detail":[{"loc":["body","reference_image_urls",${index}],"msg":"flagged","type":"content_policy_violation"}]}`;
    for (const raw of [seedance("Reference image #1"), seedance("Reference images #1, #4"), seedance("Reference images #3, #1"), fal(0)]) {
      expect(plainClipFailure(raw, true)).toBe(CLIP_SHEET_REFUSED);
    }
    // Another picture, or a clip with no storyboard: as before.
    expect(plainClipFailure(seedance("Reference image #4"), true)).toBe(CLIP_PERSON_REFUSED);
    expect(plainClipFailure(seedance("Reference images #10, #11"), true)).toBe(CLIP_PERSON_REFUSED);
    expect(plainClipFailure(seedance("Reference image #1"), false)).toBe(CLIP_PERSON_REFUSED);
    expect(plainClipFailure(seedance("Reference image #1"))).toBe(CLIP_PERSON_REFUSED);
    expect(plainClipFailure(fal(2), true)).toBe(CLIP_FAILED);
    expect(plainClipFailure(fal(0), false)).toBe(CLIP_FAILED);
  });
});
