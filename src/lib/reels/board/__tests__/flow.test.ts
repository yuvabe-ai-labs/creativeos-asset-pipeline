import { describe, expect, it, vi } from "vitest";
import { REEL_FLOW_SYSTEM, buildFlowUser, rawFlowSchema, reelFlowPrompt } from "@/prompts/reel-flow";
import { reel, shot } from "../../__tests__/fixtures";
import { SHOT_TEXT_MAX } from "../../constants";
import { cleanFlow, flowReel } from "../flow";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/image-analysis/gemini", () => ({ generateStructured: vi.fn() }));

const mk = (over = {}) => reel({ shots: [1, 2].map((n) => shot(n, {}, { begins: `Begin ${n}`, line: `Line ${n}`, speaker: "Her" })), ...over });
const same = (r = mk()) => ({ shots: [...r.shots].sort((a, b) => a.position - b.position).map((s) => ({ begins: s.text.begins, line: s.text.line, speaker: s.text.speaker })) });

describe("cleaning a flow", () => {
  it("returns only the shots that really changed, with only the changed words", () => {
    const r = mk();
    const raw = same(r);
    raw.shots[1].line = "A new line";
    expect(cleanFlow(raw, r)).toEqual([{ shotId: "shot-2", changes: { line: "A new line" } }]);
    expect(cleanFlow(same(r), r)).toEqual([]);
  });
  it("pairs entries with shots by position", () => {
    const r = mk({ shots: [shot(2, { position: 1 }), shot(1, { position: 0 })] });
    const raw = same(r);
    raw.shots[0].begins = "Changed";
    expect(cleanFlow(raw, r)).toEqual([{ shotId: "shot-1", changes: { begins: "Changed" } }]);
  });
  it("keeps the old begins when the new one is empty", () => {
    const r = mk();
    const raw = same(r);
    raw.shots[0].begins = "  ";
    expect(cleanFlow(raw, r)).toEqual([]);
  });
  it("an emptied line empties its speaker", () => {
    const r = mk();
    const raw = same(r);
    raw.shots[0].line = " ";
    expect(cleanFlow(raw, r)).toEqual([{ shotId: "shot-1", changes: { line: "", speaker: "" } }]);
  });
  it("keeps the old speaker when a new line comes back with no speaker", () => {
    const r = mk();
    const raw = same(r);
    raw.shots[0].line = "A new line";
    raw.shots[0].speaker = "";
    expect(cleanFlow(raw, r)).toEqual([{ shotId: "shot-1", changes: { line: "A new line" } }]);
  });
  it("never changes a line or speaker on a music reel or with nobody on screen", () => {
    for (const quiet of [mk({ sound: "music" }), mk({ onScreen: "none" })]) {
      const raw = same(quiet);
      raw.shots[0].line = "Something";
      raw.shots[0].speaker = "Him";
      raw.shots[1].begins = "New begin";
      expect(cleanFlow(raw, quiet)).toEqual([{ shotId: "shot-2", changes: { begins: "New begin" } }]);
    }
  });
  it("trims and cuts values", () => {
    const r = mk();
    const raw = same(r);
    raw.shots[0].line = `  ${"x".repeat(900)} `;
    const out = cleanFlow(raw, r);
    expect(out[0].changes.line).toHaveLength(SHOT_TEXT_MAX);
  });
  it("throws when the entries are not one per shot", () => {
    const r = mk();
    expect(() => cleanFlow({ shots: same(r).shots.slice(1) }, r)).toThrow();
  });
});

describe("rewriting to flow", () => {
  it("calls the model once with the prompt, the schema and who to record for", async () => {
    const r = mk();
    const generate = vi.fn(async () => same(r));
    const recordFor = { orgId: "o", clientId: "c", userId: "u" };
    const input = { reel: r, maySay: [], rules: [], details: [] };
    expect(await flowReel(input, { generate: generate as never, recordFor })).toEqual([]);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledWith({ model: reelFlowPrompt.model, system: REEL_FLOW_SYSTEM, schema: rawFlowSchema, parts: [{ text: buildFlowUser(input) }], recordFor });
  });
});
