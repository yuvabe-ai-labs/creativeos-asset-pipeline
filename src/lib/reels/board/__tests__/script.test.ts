import { describe, expect, it, vi } from "vitest";
import { reel, shot } from "../../__tests__/fixtures";
import { cleanScript, linesTooLong, scaleSeconds, writeScript } from "../script";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/image-analysis/gemini", () => ({ generateStructured: vi.fn() }));

const rawShot = (n: number, seconds = 3) => ({ seconds, sound: `Sound ${n}`, line: ` Line ${n} `, speaker: " Her " });
const raw = (count = 6) => ({ shots: Array.from({ length: count }, (_, i) => rawShot(i + 1)) });
const input = { reel: reel(), maySay: [], rules: [], details: [] };

describe("the script of a reel", () => {
  it("keeps one entry per shot and throws when the model returns a different number", () => {
    expect(cleanScript(raw(), reel())).toHaveLength(6);
    expect(() => cleanScript(raw(5), reel())).toThrow();
  });
  it("scales the seconds to add up to 20, each at least 1, as whole numbers", () => {
    expect(scaleSeconds([10, 10, 10, 10])).toEqual([5, 5, 5, 5]);
    for (const given of [[1, 1, 30], [0, 0, 0], [3, 3, 3, 3, 3, 3], [2.5, 7.5, 0.2, 40, 1, 1], Array(12).fill(9)]) {
      const out = scaleSeconds(given);
      expect(out.reduce((a, b) => a + b, 0)).toBe(20);
      expect(out.every((s) => Number.isInteger(s) && s >= 1)).toBe(true);
    }
    expect(scaleSeconds([1, 1, 30])).toEqual([1, 1, 18]);
  });
  it("blanks line and speaker for a music-only reel, and for a reel with nobody on screen", () => {
    for (const quiet of [reel({ sound: "music" }), reel({ onScreen: "none" })]) {
      const out = cleanScript(raw(), quiet);
      expect(out.every((s) => s.line === "" && s.speaker === "")).toBe(true);
      expect(out[0].sound).toBe("Sound 1");
    }
    expect(cleanScript(raw(), reel())[0]).toMatchObject({ line: "Line 1", speaker: "Her" });
  });
  it("keeps the idea's happens, framing, movement, product and the concept's begins, camera, light", () => {
    const r = reel();
    const out = cleanScript(raw(), r);
    for (const [i, s] of out.entries()) {
      const t = r.shots[i].text;
      expect(s).toMatchObject({ label: t.label, job: t.job, begins: t.begins, camera: t.camera, light: t.light,
        happens: t.happens, framing: t.framing, movement: t.movement, product: t.product });
    }
  });
  it("writes the shots in their order, whatever order they were read in", () => {
    const r = reel({ shots: [shot(2), shot(1)] });
    expect(cleanScript(raw(2), r).map((s) => s.happens)).toEqual(["Happens 1", "Happens 2"]);
  });
  it("asks the model once and records the cost for whoever it is given", async () => {
    const generate = vi.fn().mockResolvedValue(raw());
    const recordFor = { orgId: "o1", clientId: "c1", userId: "u1" };
    const out = await writeScript(reel(), input, { generate, recordFor });
    expect(out).toHaveLength(6);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate.mock.calls[0][0]).toMatchObject({ model: "gemini-3.8-flash", recordFor });
  });

  const fast = () => ({ shots: Array.from({ length: 6 }, (_, i) => ({ ...rawShot(i + 1), line: "It leaves a natural, dewy glow in the bright morning light today." })) });
  it("asks once more when the script is too fast to say, naming the long lines, and keeps the better one", async () => {
    const generate = vi.fn().mockResolvedValueOnce(fast()).mockResolvedValueOnce(raw());
    const out = await writeScript(reel(), input, { generate });
    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[1][0].parts[0].text).toContain("Your last script was too fast to say.");
    expect(generate.mock.calls[1][0].parts[0].text).toMatch(/- shot 1: 12 words in \d s \(at most \d+\)/);
    expect(linesTooLong(out)).toEqual([]);
  });
  it("keeps the first script when the second is no better or fails: a board is never lost to pace", async () => {
    const again = vi.fn().mockResolvedValue(fast());
    expect(linesTooLong(await writeScript(reel(), input, { generate: again }))).toHaveLength(6);
    expect(again).toHaveBeenCalledTimes(2);
    const broken = vi.fn().mockResolvedValueOnce(fast()).mockRejectedValueOnce(new Error("down"));
    expect(await writeScript(reel(), input, { generate: broken })).toHaveLength(6);
  });
});
