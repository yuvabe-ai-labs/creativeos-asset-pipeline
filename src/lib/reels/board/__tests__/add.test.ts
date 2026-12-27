import { describe, expect, it, vi } from "vitest";
import { REEL_SHOT_ADD_SYSTEM, buildAddUser, rawShotAddSchema, reelShotAddPrompt } from "@/prompts/reel-shot-add";
import { reel } from "../../__tests__/fixtures";
import { NOTE_NOT_FOLLOWED } from "../../constants";
import { cleanAdded, writeShot } from "../add";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/image-analysis/gemini", () => ({ generateStructured: vi.fn() }));

const r = reel();
const raw = (over: Record<string, unknown> = {}) => ({ refused: "", label: "STEP", seconds: 2, happens: "She twists the lid.", framing: "Close", movement: "Still",
  product: "The jar", begins: "Picks up from the jar", camera: "Handheld", light: "Warm lamp", sound: "Room tone", line: "Twist it open", speaker: "Her", ...over }) as never;

describe("cleaning an added shot", () => {
  it("is refused with the model's reason; none-like answers are not refusals", () => {
    expect(cleanAdded(raw({ refused: "That would claim a cure." }), r, "n")).toEqual({ refused: "That would claim a cure." });
    for (const none of ["none", "", "N/A."]) expect("text" in cleanAdded(raw({ refused: none }), r, "n")).toBe(true);
  });
  it("uses the note as the job and trims and cuts every word", () => {
    const out = cleanAdded(raw({ happens: `  ${"x".repeat(900)} `, framing: "  Wide  " }), r, "the note");
    if (!("text" in out)) throw new Error("refused");
    expect(out.text.job).toBe("the note");
    expect(out.text.happens).toHaveLength(600);
    expect(out.text.framing).toBe("Wide");
  });
  it("rounds seconds into 1 to 5, falling back to 2", () => {
    const secs = (seconds: number) => { const o = cleanAdded(raw({ seconds }), r, "n"); return "text" in o ? o.text.seconds : -1; };
    expect([secs(2.6), secs(0), secs(9), secs(NaN)]).toEqual([3, 1, 5, 2]);
  });
  it("keeps no line on a music reel or with nobody on screen, and an empty line empties the speaker", () => {
    for (const quiet of [reel({ sound: "music" }), reel({ onScreen: "none" })]) {
      const o = cleanAdded(raw(), quiet, "n");
      expect("text" in o && [o.text.line, o.text.speaker]).toEqual(["", ""]);
    }
    const o = cleanAdded(raw({ line: "  ", speaker: "Her" }), reel({ sound: "voice" } as never), "n");
    expect("text" in o && o.text.speaker).toBe("");
  });
  it("is refused when nothing happens", () => {
    expect(cleanAdded(raw({ happens: "  " }), r, "n")).toEqual({ refused: NOTE_NOT_FOLLOWED });
  });
});

describe("writing a shot", () => {
  it("calls the model once with the prompt, the schema and who to record for", async () => {
    const generate = vi.fn(async () => raw());
    const recordFor = { orgId: "o", clientId: "c", userId: "u" };
    const input = { reel: r, maySay: [], rules: [], details: [] };
    const out = await writeShot(input, 1, "A close-up", { generate: generate as never, recordFor });
    expect("text" in out).toBe(true);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledWith({ model: reelShotAddPrompt.model, system: REEL_SHOT_ADD_SYSTEM, schema: rawShotAddSchema,
      parts: [{ text: buildAddUser({ ...input, at: 1, note: "A close-up" }) }], recordFor });
  });
});
