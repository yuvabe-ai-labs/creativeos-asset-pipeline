import { describe, expect, it } from "vitest";
import { CLIP_PROMPT_RESULT } from "../../constants";
import { readClipSent, readClipSteps } from "../rows";
import { inputsWithoutSheet } from "../sheet-fallback";

// D745 — what a run keeps when Seedance refused its storyboard and the clip is sent once more without it.
const SHEET = "https://x/sheet.jpg";
const P1 = "https://x/p1.jpg";
const FACE = "https://x/a.png";
const clip = { shape: "9:16", seconds: 16, avatar: { kind: "picture", url: FACE }, skipped: [], pictures: [P1], shots: [] };
const fallback = { prompt: "WITHOUT SHEET", referenceUrls: [P1, FACE] };
const plain = () => ({ prompt: "WITH SHEET", referenceUrls: [SHEET, P1, FACE], clip, sheet: { sent: true } });
const rewritten = () => ({
  ...plain(), prompt: "REWRITE",
  steps: [{ key: "prompt", result: CLIP_PROMPT_RESULT.rewrite }, { key: "clip", result: null }],
  rewrite: { model: "m", skill: "s", outcome: "used", reason: null, builderPrompt: "WITH SHEET", seconds: 35, usage: { prompt_tokens: 10 } },
});

describe("inputsWithoutSheet", () => {
  it("keeps the prompt and pictures that were sent the second time, and why the sheet was not", () => {
    const kept = inputsWithoutSheet(plain(), fallback);
    expect(kept).toEqual({ prompt: "WITHOUT SHEET", referenceUrls: [P1, FACE], clip, sheet: { sent: false, miss: "refused" } });
    expect(readClipSent(kept)).toMatchObject({ prompt: "WITHOUT SHEET", sheetAt: null, sheetMiss: "refused", avatarAt: 1 });
  });

  it("a rewritten prompt reads as the app's own afterwards", () => {
    const kept = inputsWithoutSheet(rewritten(), fallback);
    expect(kept.rewrite).toEqual({ ...rewritten().rewrite, outcome: "refused", reason: "storyboard-refused" });
    expect(readClipSteps(kept)).toEqual([{ key: "prompt", result: CLIP_PROMPT_RESULT.own }, { key: "clip", result: null }]);
    expect(readClipSent(kept)).toMatchObject({ prompt: "WITHOUT SHEET", writer: "own" });
  });

  it("a run with no rewrite record gains none", () => {
    const kept = inputsWithoutSheet(plain(), fallback);
    expect(kept).not.toHaveProperty("rewrite");
    expect(kept).not.toHaveProperty("steps");
  });

  it("leaves the inputs it was given as they were", () => {
    const inputs = rewritten();
    inputsWithoutSheet(inputs, fallback);
    expect(inputs).toEqual(rewritten());
  });
});
