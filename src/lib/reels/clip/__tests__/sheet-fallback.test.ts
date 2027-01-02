import { describe, expect, it } from "vitest";
import { ReferenceRefusedError } from "@/lib/generations/task-failure";
import { CLIP_PROMPT_RESULT } from "../../constants";
import { readClipSent, readClipSteps } from "../rows";
import { inputsWithoutSheet, sendsWithoutSheet } from "../sheet-fallback";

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

describe("sendsWithoutSheet", () => {
  const refused = (positions: number[]) => new ReferenceRefusedError("refused", positions);

  it("sends again when the first picture was refused", () => {
    expect(sendsWithoutSheet(refused([1]), fallback)).toBe(true);
  });

  it("sends again when the first picture was refused among others", () => {
    expect(sendsWithoutSheet(refused([1, 3]), fallback)).toBe(true);
  });

  it("does not send again when only another picture was refused", () => {
    expect(sendsWithoutSheet(refused([2]), fallback)).toBe(false);
  });

  it("does not send again for a plain error that names the first picture", () => {
    expect(sendsWithoutSheet(new Error("content[1] was refused"), fallback)).toBe(false);
  });

  it("does not send again when there is nothing to send instead", () => {
    expect(sendsWithoutSheet(refused([1]), undefined)).toBe(false);
  });
});
