import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLIP_FAILED } from "../../constants";
import { CLIP_PROMPT_STEP_MS, failIfClipNotStarted, runClipPrompt, type ClipPromptDeps, type ClipPromptPayload } from "../prompt-run";
import type { ClipRewrite } from "../rewrite";

// D744 — the background step between the press and Seedance: rewrite, keep what will be sent, then
// start the clip once. Every dependency is a stand-in.
const REFS = ["https://x/p1.jpg", "https://x/a.png"];
const recordFor = { orgId: "org-1", clientId: "c1", userId: "u1", userEmail: "a@b.c" };
const payload: ClipPromptPayload = { generationId: "gen-1", modelId: "seedance", prompt: "BUILDER", referenceUrls: REFS, params: { duration: 16 }, recordFor };
const kept = () => ({ prompt: "BUILDER", referenceUrls: REFS, clip: { shape: "9:16", seconds: 16 }, steps: [{ key: "prompt", result: null }] });
const usage = { prompt_tokens: 10, completion_tokens: 5 };
const USED: ClipRewrite = { outcome: "used", prompt: "REWRITE", reason: null, seconds: 35, usage };
const OWN_LINE = "The rewrite could not be used, so the app's own prompt was sent";

let deps: { [K in keyof ClipPromptDeps]: ReturnType<typeof vi.fn> };
const run = (rewrite: ClipRewrite = USED) => {
  deps.rewrite.mockResolvedValue(rewrite);
  return runClipPrompt(payload, deps as unknown as ClipPromptDeps);
};

beforeEach(() => {
  deps = {
    rewrite: vi.fn(), getInputs: vi.fn().mockResolvedValue(kept()), saveInputs: vi.fn().mockResolvedValue(true),
    startVideo: vi.fn().mockResolvedValue(undefined), fail: vi.fn().mockResolvedValue(undefined), log: vi.fn(),
  };
});

describe("runClipPrompt", () => {
  it("gives the rewrite the builder's prompt, the pictures and whom to record the cost for", async () => {
    await run();
    expect(deps.rewrite).toHaveBeenCalledTimes(1);
    expect(deps.rewrite).toHaveBeenCalledWith({ builderPrompt: "BUILDER", referenceUrls: REFS, recordFor });
  });

  it("a rewrite that is used is kept on the run, then sent", async () => {
    expect(await run()).toEqual({ sent: "rewrite" });
    expect(deps.saveInputs).toHaveBeenCalledTimes(1);
    expect(deps.saveInputs).toHaveBeenCalledWith("gen-1", {
      ...kept(), prompt: "REWRITE",
      steps: [{ key: "prompt", result: "In Seedance's own form" }, { key: "clip", result: null }],
      rewrite: { model: "openai:gpt-6.3-astra", skill: "sd25-pe 0.1.1", outcome: "used", reason: null, builderPrompt: "BUILDER", seconds: 35, usage },
    });
    expect(deps.startVideo).toHaveBeenCalledTimes(1);
    expect(deps.startVideo).toHaveBeenCalledWith({ generationId: "gen-1", modelId: "seedance", prompt: "REWRITE", referenceUrls: REFS, params: { duration: 16 }, mockMode: false });
    expect(deps.saveInputs.mock.invocationCallOrder[0]).toBeLessThan(deps.startVideo.mock.invocationCallOrder[0]);
    expect(deps.fail).not.toHaveBeenCalled();
  });

  it("passes withoutFirst on to the clip it starts", async () => {
    deps.rewrite.mockResolvedValue(USED);
    const withoutFirst = { prompt: "WITHOUT SHEET", referenceUrls: [REFS[1]] };
    await runClipPrompt({ ...payload, withoutFirst }, deps as unknown as ClipPromptDeps);
    expect(deps.startVideo).toHaveBeenCalledTimes(1);
    expect(deps.startVideo.mock.calls[0][0]).toMatchObject({ prompt: "REWRITE", referenceUrls: REFS, withoutFirst });
  });

  it("a clip with no storyboard is started with no withoutFirst", async () => {
    await run();
    expect(deps.startVideo.mock.calls[0][0]).not.toHaveProperty("withoutFirst");
  });

  it("a rewrite the check refused sends the builder's prompt, and says so", async () => {
    expect(await run({ outcome: "refused", reason: "spoken-lines", seconds: 30, usage })).toEqual({ sent: "own" });
    expect(deps.saveInputs).toHaveBeenCalledWith("gen-1", {
      ...kept(), prompt: "BUILDER",
      steps: [{ key: "prompt", result: OWN_LINE }, { key: "clip", result: null }],
      rewrite: { model: "openai:gpt-6.3-astra", skill: "sd25-pe 0.1.1", outcome: "refused", reason: "spoken-lines", builderPrompt: "BUILDER", seconds: 30, usage },
    });
    expect(deps.startVideo).toHaveBeenCalledTimes(1);
    expect(deps.startVideo.mock.calls[0][0].prompt).toBe("BUILDER");
  });

  it("a rewrite that never answered sends the builder's prompt", async () => {
    expect(await run({ outcome: "failed", reason: "timeout", seconds: 120, usage: null })).toEqual({ sent: "own" });
    expect(deps.saveInputs.mock.calls[0][1]).toMatchObject({ prompt: "BUILDER", steps: [{ key: "prompt", result: OWN_LINE }, { key: "clip", result: null }], rewrite: { outcome: "failed", reason: "timeout", usage: null } });
    expect(deps.startVideo.mock.calls[0][0].prompt).toBe("BUILDER");
  });

  it("a rewrite that throws is treated as one that never answered", async () => {
    deps.rewrite.mockRejectedValue(new Error("boom"));
    expect(await runClipPrompt(payload, deps as unknown as ClipPromptDeps)).toEqual({ sent: "own" });
    expect(deps.startVideo.mock.calls[0][0].prompt).toBe("BUILDER");
  });

  it("when the rewrite cannot be kept, the prompt already kept is the one sent", async () => {
    deps.saveInputs.mockRejectedValue(new Error("db"));
    expect(await run()).toEqual({ sent: "own" });
    expect(deps.startVideo).toHaveBeenCalledTimes(1);
    expect(deps.startVideo.mock.calls[0][0].prompt).toBe("BUILDER");
    // The second try keeps the truth: the app's own prompt was sent.
    expect(deps.saveInputs).toHaveBeenCalledTimes(2);
    expect(deps.saveInputs.mock.calls[1][1]).toMatchObject({ prompt: "BUILDER", steps: [{ key: "prompt", result: OWN_LINE }, { key: "clip", result: null }] });
    expect(deps.fail).not.toHaveBeenCalled();
  });

  it("a run that is gone or already failed is left alone: no rewrite is paid for, nothing kept, no clip started", async () => {
    deps.getInputs.mockResolvedValue(null);
    expect(await run()).toEqual({ sent: "nothing" });
    expect(deps.rewrite).not.toHaveBeenCalled();
    expect(deps.saveInputs).not.toHaveBeenCalled();
    expect(deps.startVideo).not.toHaveBeenCalled();
    expect(deps.fail).not.toHaveBeenCalled();
  });

  it("a run that stopped running while the prompt was written starts no clip", async () => {
    deps.saveInputs.mockResolvedValue(false);
    expect(await run()).toEqual({ sent: "nothing" });
    expect(deps.startVideo).not.toHaveBeenCalled();
    expect(deps.fail).not.toHaveBeenCalled();
  });

  it("the run is read before the rewrite is paid for", async () => {
    await run();
    expect(deps.getInputs).toHaveBeenCalledTimes(1);
    expect(deps.getInputs.mock.invocationCallOrder[0]).toBeLessThan(deps.rewrite.mock.invocationCallOrder[0]);
  });

  it("a read that fails once is tried again", async () => {
    deps.getInputs.mockRejectedValueOnce(new Error("db"));
    expect(await run()).toEqual({ sent: "rewrite" });
    expect(deps.getInputs).toHaveBeenCalledTimes(2);
    expect(deps.fail).not.toHaveBeenCalled();
  });

  it("a run that cannot be read is not taken for gone, and no clip is started blind: it is failed and refunded, with nothing spent", async () => {
    deps.getInputs.mockRejectedValue(new Error("db"));
    expect(await run()).toEqual({ sent: "nothing" });
    expect(deps.rewrite).not.toHaveBeenCalled();
    expect(deps.startVideo).not.toHaveBeenCalled();
    expect(deps.fail).toHaveBeenCalledTimes(1);
    expect(deps.fail).toHaveBeenCalledWith("gen-1", CLIP_FAILED);
  });

  it("a start that fails once is tried once more, under the same key, and nothing is failed", async () => {
    deps.startVideo.mockRejectedValueOnce(new Error("timeout"));
    expect(await run()).toEqual({ sent: "rewrite" });
    expect(deps.startVideo).toHaveBeenCalledTimes(2);
    expect(deps.startVideo.mock.calls[1][0]).toEqual(deps.startVideo.mock.calls[0][0]);
    expect(deps.fail).not.toHaveBeenCalled();
  });

  it("a clip that cannot be started fails the run once, and throws nothing", async () => {
    deps.startVideo.mockRejectedValue(new Error("trigger down"));
    await expect(run()).resolves.toEqual({ sent: "nothing" });
    expect(deps.startVideo).toHaveBeenCalledTimes(2);
    expect(deps.fail).toHaveBeenCalledTimes(1);
    expect(deps.fail).toHaveBeenCalledWith("gen-1", CLIP_FAILED);
  });
});

// A task killed for running too long gets no failure hook (Trigger.dev), so no step may hang:
// each one gives up by itself, well inside the task's limit.
describe("runClipPrompt: a step that never answers", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("a read that hangs is given up on, and the run is failed and refunded", async () => {
    deps.getInputs.mockReturnValue(new Promise(() => undefined));
    const done = run();
    await vi.advanceTimersByTimeAsync(CLIP_PROMPT_STEP_MS * 2 + 10);
    expect(await done).toEqual({ sent: "nothing" });
    expect(deps.rewrite).not.toHaveBeenCalled();
    expect(deps.fail).toHaveBeenCalledWith("gen-1", CLIP_FAILED);
  });

  it("a save that hangs is given up on, and the app's own prompt is sent", async () => {
    deps.saveInputs.mockReturnValue(new Promise(() => undefined));
    const done = run();
    await vi.advanceTimersByTimeAsync(CLIP_PROMPT_STEP_MS * 2 + 10);
    expect(await done).toEqual({ sent: "own" });
    expect(deps.startVideo.mock.calls[0][0].prompt).toBe("BUILDER");
  });

  it("a start that hangs is given up on, and the run is failed", async () => {
    deps.startVideo.mockReturnValue(new Promise(() => undefined));
    const done = run();
    await vi.advanceTimersByTimeAsync(CLIP_PROMPT_STEP_MS * 2 + 10);
    expect(await done).toEqual({ sent: "nothing" });
    expect(deps.fail).toHaveBeenCalledWith("gen-1", CLIP_FAILED);
  });
});

describe("failIfClipNotStarted", () => {
  it("fails a run whose clip step was never written", async () => {
    await failIfClipNotStarted("gen-1", deps as unknown as ClipPromptDeps);
    expect(deps.fail).toHaveBeenCalledWith("gen-1", CLIP_FAILED);
  });
  it("leaves a run whose clip was started: Seedance may already be working", async () => {
    deps.getInputs.mockResolvedValue({ ...kept(), steps: [{ key: "prompt", result: "x" }, { key: "clip", result: null }] });
    await failIfClipNotStarted("gen-1", deps as unknown as ClipPromptDeps);
    expect(deps.fail).not.toHaveBeenCalled();
  });
  it("leaves a run that is gone or no longer running", async () => {
    deps.getInputs.mockResolvedValue(null);
    await failIfClipNotStarted("gen-1", deps as unknown as ClipPromptDeps);
    expect(deps.fail).not.toHaveBeenCalled();
  });
});
