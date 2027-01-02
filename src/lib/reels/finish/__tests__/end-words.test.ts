import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/image-analysis/gemini", () => ({ generateStructured: vi.fn() }));

import { REEL_END_WORDS_SYSTEM, endWordsUser, reelEndWordsPrompt } from "@/prompts/reel-end-words";
import type { ShotText } from "../../schema";
import { END_WORDS_TIMEOUT_MS, writeEndWords } from "../end-words";

// Asking the model for the end card's line and button words (D742). The model is faked; what is
// tested is what code makes of the answer and what the request says.

const shot = (label: string, line: string): ShotText => ({
  label, job: `job of ${label}`, begins: "", camera: "", light: "", happens: `${label} happens`, framing: "close-up", movement: "pan left",
  product: "in hand", seconds: 4, sound: "", line, speaker: "",
}) as unknown as ShotText;
const args = { shots: [shot("Hook", "Dry skin again?"), shot("Close", "")], product: "Kojic Night Cream", where: "Purplle" };
type Ask = NonNullable<Parameters<typeof writeEndWords>[1]>["ask"];
const fake = (answer: unknown) => vi.fn(async () => answer);
const run = (ask: unknown, timeoutMs?: number) => writeEndWords(args, { ask: ask as Ask, timeoutMs });

describe("asking for the end card's words", () => {
  it("returns a good answer cleaned, and never where to buy", async () => {
    const got = await run(fake({ line: "  Softer skin\n by morning ", button: "Shop on  Purplle", where: "elsewhere" }));
    expect(got).toEqual({ line: "Softer skin by morning", button: "Shop on Purplle" });
  });
  it.each([
    ["a line over 40 characters", { line: "x".repeat(41), button: "Shop now" }],
    ["a button over 24 characters", { line: "Softer skin", button: "x".repeat(25) }],
    ["an empty line", { line: "  ", button: "Shop now" }],
    ["an empty button", { line: "Softer skin", button: "" }],
    ["no answer", null],
  ])("refuses %s", async (_, answer) => {
    await expect(run(fake(answer))).rejects.toThrow(/end card words/);
  });
  it("a request that fails throws", async () => {
    await expect(run(vi.fn(async () => { throw new Error("503"); }))).rejects.toThrow("503");
  });
  it("a request that never answers throws after the time limit", async () => {
    await expect(run(vi.fn(() => new Promise(() => {})), 10)).rejects.toThrow(/no answer/);
    expect(END_WORDS_TIMEOUT_MS).toBe(30_000);
  });
  it("asks once, with the prompt's model and text only, and passes recordFor", async () => {
    const ask = fake({ line: "Softer skin", button: "Shop now" });
    const recordFor = { kind: "x" } as never;
    await writeEndWords({ ...args, recordFor }, { ask: ask as unknown as Ask });
    expect(ask).toHaveBeenCalledTimes(1);
    const call = (ask.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(call.model).toBe(reelEndWordsPrompt.model);
    expect(call.system).toBe(REEL_END_WORDS_SYSTEM);
    expect(call.recordFor).toBe(recordFor);
    expect(call.parts).toEqual([{ text: endWordsUser(args) }]);
  });
  it("names the product, the shop and each shot's job and spoken line", () => {
    const text = endWordsUser(args);
    expect(text).toContain("Kojic Night Cream");
    expect(text).toContain("Purplle");
    expect(text).toContain("job of Hook");
    expect(text).toContain("Dry skin again?");
    expect(text).toContain("no voice");
    expect(endWordsUser({ ...args, where: "" })).not.toContain("shop");
  });
  it("the system text gives the limits and the words to use with no shop", () => {
    for (const s of ["40", "24", "Shop on Purplle", "Shop now"]) expect(REEL_END_WORDS_SYSTEM).toContain(s);
  });
  it("a shop whose name would not fit the button is not named: over-long words count as not written", () => {
    expect(REEL_END_WORDS_SYSTEM).toContain('If naming the shop would pass 24 characters, write "Shop now"');
  });
});
