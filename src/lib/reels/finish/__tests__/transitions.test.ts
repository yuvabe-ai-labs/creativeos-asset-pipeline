import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/image-analysis/gemini", () => ({ generateStructured: vi.fn() }));

import { REEL_TRANSITIONS_SYSTEM, reelTransitionsPrompt, transitionsUser } from "@/prompts/reel-transitions";
import type { ShotText } from "../../schema";
import { TRANSITIONS_TIMEOUT_MS, rankTransitions } from "../transitions";

// Asking the model which transitions suit each cut (D739). The model is faked; what is tested is
// what code makes of the answer and what the request says.

const shot = (label: string, line: string): ShotText => ({
  label, job: `job of ${label}`, begins: "", camera: "", light: "", happens: `${label} happens`, framing: "close-up", movement: "pan left",
  product: "in hand", seconds: 4, sound: "", line, speaker: "",
}) as unknown as ShotText;
const shots = [shot("Hook", "Dry skin again?"), shot("Proof", ""), shot("Close", "Try it tonight.")];
const args = { shots, cuts: [4.2, 8], product: "Kojic Night Cream" };
const fake = (answer: unknown) => vi.fn(async () => answer);
const run = (a: typeof args & { recordFor?: never }, ask: ReturnType<typeof fake>, timeoutMs?: number) =>
  rankTransitions(a, { ask: ask as unknown as NonNullable<Parameters<typeof rankTransitions>[1]>["ask"], timeoutMs });

describe("asking which transitions suit each cut", () => {
  it("cleans the answer: unknown kinds go, and cut numbers from 1 become indexes from 0", async () => {
    const ask = fake({ cuts: [{ suits: ["dip", "wipe"] }, { suits: [] }], order: [2, 1] });
    expect(await run(args, ask)).toEqual({ ranked: [["dip"], []], order: [1, 0] });
  });
  it("one entry for two cuts still gives two lists", async () => {
    const ask = fake({ cuts: [{ suits: ["flash", "zoom"] }], order: [1] });
    const got = await run(args, ask);
    expect(got.ranked).toEqual([["flash", "zoom"], []]);
    expect(got.order).toEqual([0, 1]);
  });
  it("an order naming a cut twice or one that does not exist keeps what it can", async () => {
    const got = await run(args, fake({ cuts: [], order: [2, 2, 9, 0] }));
    expect(got.order).toEqual([1, 0]);
    expect(got.ranked).toEqual([[], []]);
  });
  it("asks once, with the prompt's model, and passes recordFor", async () => {
    const ask = fake({ cuts: [], order: [] });
    const recordFor = { kind: "x" } as never;
    await rankTransitions({ ...args, recordFor }, { ask: ask as never });
    expect(ask).toHaveBeenCalledTimes(1);
    const call = (ask.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(call.model).toBe(reelTransitionsPrompt.model);
    expect(call.recordFor).toBe(recordFor);
    expect(call.system).toBe(REEL_TRANSITIONS_SYSTEM);
  });
  it("names each shot's line and each cut's time and shots", () => {
    const text = transitionsUser(args);
    expect(text).toContain("Dry skin again?");
    expect(text).toContain("Try it tonight.");
    expect(text).toContain("no voice");
    expect(text).toContain("Cut 1 at 4.2 s: from shot 1 to shot 2");
    expect(text).toContain("Cut 2 at 8 s: from shot 2 to shot 3");
    expect(text).toContain("Kojic Night Cream");
  });
  it("the system text says what each transition is for, and leaves the limits to code", () => {
    for (const k of ["flash", "leak", "zoom", "dip", "whip"]) expect(REEL_TRANSITIONS_SYSTEM.toLowerCase()).toContain(k);
    expect(REEL_TRANSITIONS_SYSTEM).not.toMatch(/allowed/i);
    expect(REEL_TRANSITIONS_SYSTEM).not.toMatch(/mid-sentence/i);
  });
  it("a request that fails throws", async () => {
    await expect(rankTransitions(args, { ask: vi.fn(async () => { throw new Error("503"); }) as never })).rejects.toThrow("503");
  });
  it("a request that never answers throws after the time limit", async () => {
    const never = vi.fn(() => new Promise(() => {}));
    await expect(run(args, never as never, 20)).rejects.toThrow(/no answer/);
    expect(TRANSITIONS_TIMEOUT_MS).toBe(30_000);
  });
});

// D740: a clip's cuts are taken as they are, also when they are not one fewer than the script's shots.
describe("a clip whose cuts are not one fewer than its shots", () => {
  const EVERY = ["flash", "leak", "zoom", "whip", "dip"];
  const sent = (ask: ReturnType<typeof fake>) => (ask.mock.calls[0] as unknown as [{ parts: [{ text: string }] }])[0].parts[0].text;
  it("more cuts than shot changes: the extra cuts are not sent, get every kind, and come last", async () => {
    const ask = fake({ cuts: [{ suits: ["dip"] }, { suits: [] }], order: [2, 1] });
    const got = await run({ shots, cuts: [2, 4, 6, 8, 10], product: "x" }, ask);
    expect(got).toEqual({ ranked: [["dip"], [], EVERY, EVERY, EVERY], order: [1, 0, 2, 3, 4] });
    expect(sent(ask)).toContain("Cut 2 at 4 s: from shot 2 to shot 3");
    expect(sent(ask)).not.toContain("Cut 3");
  });
  it("fewer cuts than shot changes: every cut is sent, paired from the first shot", async () => {
    const five = [...shots, shot("Use", ""), shot("End", "Bye.")];
    const ask = fake({ cuts: [{ suits: ["zoom"] }, { suits: ["whip"] }], order: [1, 2] });
    expect(await run({ shots: five, cuts: [3, 9], product: "x" }, ask)).toEqual({ ranked: [["zoom"], ["whip"]], order: [0, 1] });
    expect(sent(ask)).toContain("Shot 5 (End)");
    expect(sent(ask)).toContain("Cut 2 at 9 s: from shot 2 to shot 3");
  });
  it.each([[[] as typeof shots], [[shots[0]]]])("no shot change in the script: the model is not asked", async (few) => {
    const ask = fake({ cuts: [], order: [] });
    expect(await run({ shots: few, cuts: [2, 4, 6], product: "x" }, ask)).toEqual({ ranked: [EVERY, EVERY, EVERY], order: [0, 1, 2] });
    expect(ask).not.toHaveBeenCalled();
  });
  it("an order number that names an extra cut is dropped", async () => {
    const ask = fake({ cuts: [{ suits: ["dip"] }, { suits: ["flash"] }], order: [4, 2, 1] });
    expect((await run({ shots, cuts: [2, 4, 6, 8], product: "x" }, ask)).order).toEqual([1, 0, 2, 3]);
  });
});
