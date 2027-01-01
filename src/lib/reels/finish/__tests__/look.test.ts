import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/image-analysis/gemini", () => ({ generateStructured: vi.fn() }));

import { REEL_LOOK_ASK, REEL_LOOK_SYSTEM, rawLookSchema, reelLookPrompt } from "@/prompts/reel-look";
import { LOOK_AT_ONCE, LOOK_EVERY_SECONDS, LOOK_FFMPEG_TIMEOUT_MS, LOOK_FRAME_TIMEOUT_MS, findLook } from "../look";

// Looking at a clip (D738): where it cuts, and what a model finds in a frame every half second.
// The model, ffmpeg and the disk are faked; what is tested is what code makes of the answers.

const framesOf = (count: number) => Array.from({ length: count }, (_, i) => ({ t: i * 0.5, file: `f${i}.jpg` }));
const args = { clipFile: "/tmp/x/clip.mp4", dir: "/tmp/x", product: "Kojic Acid Night Cream" };
type Ask = (a: { parts: Array<{ text?: string; inlineData?: { data: string } }> }) => Promise<unknown>;
function deps(over: { count?: number; ask?: Ask; cuts?: number[]; frameTimeoutMs?: number } = {}) {
  return {
    ...(over.frameTimeoutMs === undefined ? {} : { frameTimeoutMs: over.frameTimeoutMs }),
    measure: vi.fn(async () => ({ lengthSeconds: 8, cuts: over.cuts ?? [2.5] })),
    frames: vi.fn(async () => framesOf(over.count ?? 2)),
    read: vi.fn(async (file: string) => Buffer.from(file)),
    ask: vi.fn(over.ask ?? (async () => ({ found: [] }))),
  };
}
/** The fakes stand in for the model, ffmpeg and the disk: their types are looser than the real ones. */
const look = (a: Parameters<typeof findLook>[0], d: ReturnType<typeof deps>) => findLook(a, d as unknown as Parameters<typeof findLook>[1]);
/** The frame a request was about, from the picture it carried (the fake `read` gives the file's name as its bytes). */
const frameOf = (a: Parameters<Ask>[0]) => Number(/f(\d+)\.jpg/.exec(Buffer.from(a.parts[0].inlineData!.data, "base64").toString())![1]);

describe("looking at a clip", () => {
  it("turns a box from thousandths of the frame into pixels of 1080 x 1920", async () => {
    const d = deps({ count: 1, ask: async () => ({ found: [{ kind: "face", box_2d: [500, 250, 750, 750] }] }) });
    expect(await look(args, d)).toEqual({ cuts: [2.5], frames: [{ t: 0, found: [{ kind: "face", x: 270, y: 960, w: 540, h: 480 }] }] });
  });
  it("drops a box of three numbers, one that is upside down, and a kind it was not asked for", async () => {
    const found = [{ kind: "face", box_2d: [500, 250, 750] }, { kind: "label", box_2d: [750, 250, 500, 750] }, { kind: "hand", box_2d: [0, 0, 100, 100] },
      { kind: "product", box_2d: [0, 0, "x", 100] }, { kind: "product" }, { kind: "product", box_2d: [100, 100, 200, 200] }];
    const d = deps({ count: 1, ask: async () => ({ found }) });
    expect((await look(args, d)).frames).toEqual([{ t: 0, found: [{ kind: "product", x: 108, y: 192, w: 108, h: 192 }] }]);
  });
  it("an answer with no list, or a box past the frame, never reaches the look unclean", async () => {
    const d = deps({ count: 2, ask: async (a) => (frameOf(a) === 0 ? {} : { found: [{ kind: "face", box_2d: [900, 900, 1400, 1400] }] }) });
    expect((await look(args, d)).frames).toEqual([{ t: 0, found: [] }, { t: 0.5, found: [{ kind: "face", x: 972, y: 1728, w: 108, h: 192 }] }]);
  });
  it("asks once per frame, never more than 8 at once, and keeps the frames in order", async () => {
    let live = 0, most = 0;
    const d = deps({ count: 20, ask: async (a) => {
      live++; most = Math.max(most, live);
      await new Promise((r) => setTimeout(r, 2));
      live--;
      return { found: frameOf(a) === 19 ? [{ kind: "face", box_2d: [0, 0, 500, 500] }] : [] };
    } });
    const found = await look(args, d);
    expect(d.ask).toHaveBeenCalledTimes(20);
    expect(most).toBe(LOOK_AT_ONCE);
    expect(LOOK_AT_ONCE).toBe(8);
    expect(found.frames.map((f) => f.t)).toEqual(framesOf(20).map((f) => f.t));
    expect(found.frames[19].found).toHaveLength(1);
  });
  it("takes a frame every half second, and the cuts from the clip's own file", async () => {
    const d = deps({ cuts: [1.5, 4] });
    const found = await look(args, d);
    expect(LOOK_EVERY_SECONDS).toBe(0.5);
    // Each ffmpeg run is given a limit: a run that hangs is a look that failed, never a finish that waits.
    expect(d.measure).toHaveBeenCalledWith(args.clipFile, LOOK_FFMPEG_TIMEOUT_MS);
    expect(d.frames).toHaveBeenCalledWith(args.clipFile, expect.stringContaining("look"), 0.5, LOOK_FFMPEG_TIMEOUT_MS);
    expect(LOOK_FFMPEG_TIMEOUT_MS).toBe(60_000);
    expect(found.cuts).toEqual([1.5, 4]);
  });
  it("never asks about more frames than a look keeps", async () => {
    const d = deps({ count: 200 });
    expect((await look(args, d)).frames).toHaveLength(80);
    expect(d.ask).toHaveBeenCalledTimes(80);
  });
  it("one failed request of 20 is a frame with nothing found", async () => {
    const d = deps({ count: 20, ask: async (a) => { if (frameOf(a) === 3) throw new Error("503"); return { found: [{ kind: "face", box_2d: [0, 0, 500, 500] }] }; } });
    const found = await look(args, d);
    expect(found.frames).toHaveLength(20);
    expect(found.frames[3]).toEqual({ t: 1.5, found: [] });
    expect(found.frames[4].found).toHaveLength(1);
  });
  it("10 failed of 20 is still a look; 11 failed of 20 is thrown", async () => {
    const failing = (n: number): Ask => async (a) => { if (frameOf(a) < n) throw new Error("503"); return { found: [] }; };
    expect((await look(args, deps({ count: 20, ask: failing(10) }))).frames).toHaveLength(20);
    await expect(look(args, deps({ count: 20, ask: failing(11) }))).rejects.toThrow(/11 of 20/);
  });
  it("a request that never answers is a frame with nothing found, after its time is up", async () => {
    const never = new Promise<never>(() => {});
    const d = deps({ count: 4, frameTimeoutMs: 20, ask: (a) => (frameOf(a) === 1 ? never : Promise.resolve({ found: [{ kind: "face", box_2d: [0, 0, 500, 500] }] })) });
    const found = await look(args, d);
    expect(found.frames.map((f) => f.found.length)).toEqual([1, 0, 1, 1]);
    expect(LOOK_FRAME_TIMEOUT_MS).toBe(20_000);
  });
  it("requests that never answer cannot hold a finish: the look is thrown once more than half have run out of time", async () => {
    const d = deps({ count: 4, frameTimeoutMs: 20, ask: () => new Promise<never>(() => {}) });
    await expect(look(args, d)).rejects.toThrow(/4 of 4/);
  });
  it("throws when the cuts cannot be measured, before anything is asked", async () => {
    const d = deps();
    d.measure.mockRejectedValue(new Error("ffmpeg could not measure the video"));
    await expect(look(args, d)).rejects.toThrow("ffmpeg could not measure the video");
    expect(d.ask).not.toHaveBeenCalled();
  });
  it("throws when no frame could be taken: that is a clip not looked at, never a clip with nothing in it", async () => {
    await expect(look(args, deps({ count: 0 }))).rejects.toThrow(/no frame/);
  });
  it("names the product in what the model is told, sends the frame as a picture, and has each request's cost recorded", async () => {
    const d = deps({ count: 3 });
    const recordFor = { orgId: "o1", clientId: "c1" };
    await look({ ...args, recordFor }, d);
    expect(d.ask).toHaveBeenCalledTimes(3);
    for (const [call] of d.ask.mock.calls as unknown as Array<[Record<string, unknown>]>) {
      expect(call).toMatchObject({ model: reelLookPrompt.model, system: REEL_LOOK_SYSTEM("Kojic Acid Night Cream"), schema: rawLookSchema, recordFor });
      expect(call.parts).toEqual([{ inlineData: { mimeType: "image/jpeg", data: expect.any(String) } }, { text: REEL_LOOK_ASK }]);
    }
  });
});

describe("what the model is asked about a frame", () => {
  const system = REEL_LOOK_SYSTEM("Kojic Acid Night Cream, a white jar");
  it("names the product and the three kinds, and how a box is written", () => {
    expect(system).toContain("Kojic Acid Night Cream, a white jar");
    for (const kind of ['"product"', '"label"', '"face"']) expect(system).toContain(kind);
    expect(system).toContain("[ymin, xmin, ymax, xmax]");
    expect(system).toContain("0 to 1000");
  });
  it("tells it to leave out what it is unsure of", () => {
    expect(system).toContain("Do not return hands, props, other products or anything you are unsure of");
  });
  it("a product with no name is still asked about", () => expect(REEL_LOOK_SYSTEM("")).toContain("not named"));
  it("uses the reels' own fast model", () => expect(reelLookPrompt).toEqual({ id: "reel-look", version: "1.0.0", model: "gemini-3.8-flash" }));
  it("accepts any kind and any list of numbers: code decides what is kept", () => {
    expect(rawLookSchema.safeParse({ found: [{ kind: "hand", box_2d: [1, 2] }] }).success).toBe(true);
  });
});
