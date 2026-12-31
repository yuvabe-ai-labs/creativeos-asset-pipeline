import { describe, expect, it, vi } from "vitest";
import { REEL_STRESS_SYSTEM, rawStressSchema, reelStressPrompt, stressUser } from "@/prompts/reel-stress";
import { rankStressed } from "../stress";

// A model ranks a clip's caption words to stress (D726, D734); this cleans what it answers.
const words = ["My", "night", "routine", "ends", "with", "kojic", "cream"].map((text, i) => ({ text, start: i * 0.3, end: i * 0.3 + 0.2 }));
const args = { words, lines: ["My night routine ends with kojic cream."], product: "Kojic Acid Night Cream" };
const answering = (answer: unknown) => vi.fn().mockResolvedValue(answer);

describe("ranking the words to stress", () => {
  it("a clean ranking comes back as given", async () => {
    expect(await rankStressed(args, { ask: answering({ ranked: [5, 6, 1] }) })).toEqual([5, 6, 1]);
  });
  it("drops what is not a word of this clip: out of range, negative, fractional, repeated", async () => {
    expect(await rankStressed(args, { ask: answering({ ranked: [5, 7, -1, 2.5, 5, 6, 99] }) })).toEqual([5, 6]);
  });
  it("an answer with no ranking stresses nothing", async () => {
    expect(await rankStressed(args, { ask: answering({}) })).toEqual([]);
    expect(await rankStressed(args, { ask: answering({ ranked: "kojic" }) })).toEqual([]);
  });
  it("asks once, with the numbered words, and has the cost recorded for the brand it was spent on", async () => {
    const ask = answering({ ranked: [] });
    const recordFor = { orgId: "o1", clientId: "c1" };
    await rankStressed({ ...args, recordFor }, { ask });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith({ model: reelStressPrompt.model, system: REEL_STRESS_SYSTEM, schema: rawStressSchema, parts: [{ text: stressUser(args) }], recordFor });
  });
  it("a failed call is thrown: the run decides what that means", async () => {
    await expect(rankStressed(args, { ask: vi.fn().mockRejectedValue(new Error("503")) })).rejects.toThrow("503");
  });
});

describe("what the model is asked", () => {
  const text = stressUser(args);
  it("numbers every caption word from 0, so the answer is indexes and never spellings", () => {
    words.forEach((w, i) => expect(text).toContain(`${i}: ${w.text}`));
  });
  it("names the product and gives the script's lines", () => {
    expect(text).toContain("Kojic Acid Night Cream");
    expect(text).toContain("My night routine ends with kojic cream.");
  });
  it("is asked for what a viewer must remember", () => {
    for (const kind of ["concern", "ingredient", "result", "brand", "where to buy"]) expect(REEL_STRESS_SYSTEM).toContain(kind);
  });
  it("uses the reels' own fast model", () => expect(reelStressPrompt.model).toBe("gemini-3.8-flash"));
});
