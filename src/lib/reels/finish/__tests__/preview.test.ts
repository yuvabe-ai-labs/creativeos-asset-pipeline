import { describe, expect, it, vi } from "vitest";
import type { ReelFinishRow } from "@/lib/db/types";
import { reel } from "../../__tests__/fixtures";
import type { ReelClip, ShotText } from "../../schema";
import { previewOf, type PreviewDeps } from "../preview";
import { runReelFinish, type FinishDeps } from "../run";
import { DEFAULT_TRANSITIONS } from "@/lib/reels/constants";

// What the board's preview draws (D734): the same words the finish run lays over the clip.
const said = (text: string) => text.split(" ").map((t, i) => ({ text: t, start: i * 0.4, end: i * 0.4 + 0.3 }));
const HEARD = said("try um dermdoc today honestly");
const SCRIPT = ["Try DermDoc today"];
const clip = (over: Partial<ReelClip> = {}): ReelClip => ({
  id: "v1", status: "ready", error: null, modelId: "m", shape: "9:16", seconds: 20, videoUrl: "https://files/clip.mp4", avatar: null, skipped: [],
  version: 1, createdAt: "2026-12-31T09:00:00Z", finish: null, sent: null, steps: [], resolution: null, ...over,
});
const BRAND = { name: "DermDoc", logoUrl: null };
const deps = (over: Partial<PreviewDeps> = {}): PreviewDeps => ({
  getHeard: vi.fn(async () => ({ words: HEARD, stressed: [2, 0], look: null })),
  getScript: vi.fn(async () => SCRIPT),
  ...over,
});

describe("what a reel's preview draws", () => {
  it("the newest ready clip, its words as drawn and its kept ranking", async () => {
    const d = deps();
    expect(await previewOf(reel({ clips: [clip()] }), BRAND, d)).toEqual({
      versionId: "v1", clipUrl: "https://files/clip.mp4",
      words: [{ text: "Try", start: 0, end: 0.3 }, { text: "DermDoc", start: 0.8, end: 1.1 }, { text: "today", start: 1.2000000000000002, end: 1.5000000000000002 }],
      ranked: [2, 0], look: null, transitions: null,
      end: { words: null, brandName: "DermDoc", logo: null },
    });
  });
  it("the look kept on the clip's finish, cleaned, from the same read as the words (D738)", async () => {
    const face = { kind: "face", x: 300, y: 1300, w: 480, h: 300 };
    const d = deps({ getHeard: vi.fn(async () => ({ words: HEARD, stressed: null, look: { cuts: [2.5], frames: [{ t: 0, found: [face, { kind: "hand", x: 0, y: 0, w: 9, h: 9 }] }] } })) });
    expect((await previewOf(reel({ clips: [clip()] }), BRAND, d))?.look).toEqual({ cuts: [2.5], frames: [{ t: 0, found: [face] }] });
    expect(d.getHeard).toHaveBeenCalledTimes(1);
    expect(d.getScript).toHaveBeenCalledTimes(1);
  });
  it("the transitions kept on the clip's finish, cleaned, from the same read as the words, and nothing else read (D739)", async () => {
    const kept = { cuts: [2, 4], shots: 3, ranked: [["flash", "spin"], ["dip"]], order: [1, 0] };
    const d = deps({ getHeard: vi.fn(async () => ({ words: HEARD, stressed: null, look: null, transitions: kept })) });
    expect((await previewOf(reel({ clips: [clip()] }), BRAND, d))?.transitions).toEqual({ cuts: [2, 4], shots: 3, ranked: [["flash"], ["dip"]], order: [1, 0] });
    expect(Object.keys(d)).toEqual(["getHeard", "getScript"]);
    expect(d.getHeard).toHaveBeenCalledTimes(1);
    expect(d.getScript).toHaveBeenCalledTimes(1);
  });
  it("a clip finished before transitions has none: every cut plain", async () => {
    expect((await previewOf(reel({ clips: [clip()] }), BRAND, deps()))?.transitions).toBeNull();
    expect((await previewOf(reel({ clips: [clip()] }), BRAND, deps({ getHeard: vi.fn(async () => ({ words: HEARD, stressed: null, look: null, transitions: "x" })) })))?.transitions).toBeNull();
  });
  it("a reel finished before clips were looked at has no look, and the preview asks for none", async () => {
    const d = deps();
    expect((await previewOf(reel({ clips: [clip()] }), BRAND, d))?.look).toBeNull();
    // Its two reads, and nothing else: a preview never looks at a clip.
    expect(Object.keys(d)).toEqual(["getHeard", "getScript"]);
    expect(d.getHeard).toHaveBeenCalledTimes(1);
    expect(d.getScript).toHaveBeenCalledTimes(1);
  });
  it("draws exactly the words the finish run lays over the clip, for the same heard words and script", async () => {
    const buildPage = vi.fn(async () => {});
    const run: FinishDeps = {
      getFinish: async () => ({ id: "f1", org_id: "o1", reel_id: "r1", version_id: "v1", status: "working", steps: [], words: HEARD, output: null, error: null,
        faults: [], notes: [], trimmed: false, made_with: null, stressed: [], look: null, transitions: null, run_token: "t1", created_at: "", updated_at: "" } satisfies ReelFinishRow),
      saveWords: async () => {}, setSteps: async () => {}, complete: async () => {}, getShots: async () => SCRIPT.map((line) => ({ line } as ShotText)), listen: async () => HEARD,
      tmpDir: async () => "/tmp/f", download: async () => {}, measure: async () => ({ width: 1080, height: 1920, seconds: 20, hasAudio: true }),
      buildPage, render: async () => ({ ok: true, seconds: 1, tail: "" }), upload: async () => "https://files/f.mp4", cleanUp: async () => {}, log: () => {},
      getSettings: async () => ({ captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false }), getProductName: async () => "Cream", rank: async () => [], saveStressed: async () => {},
      look: async () => ({ cuts: [], frames: [] }), saveLook: async () => {},
      cuts: async () => [], rankTransitions: async () => ({ ranked: [], order: [] }), saveTransitions: async () => {},
      getEndInfo: async () => ({ words: null, brandName: "", logoUrl: null, where: "" }), writeEndWords: async () => ({ line: "", button: "" }), saveEndWords: async () => true,
      fetchLogo: async () => "logo.png", lastFrame: async () => "last.jpg",
    };
    await runReelFinish({ reelId: "r1", clientId: "c1", versionId: "v1", clipUrl: "https://files/clip.mp4", token: "t1" }, run);
    const drawn = (buildPage.mock.calls[0] as unknown as [string, { words: unknown }])[1].words;
    expect((await previewOf(reel({ clips: [clip()] }), BRAND, deps()))?.words).toEqual(drawn);
  });
  it("its two reads go out together (rule 5)", async () => {
    const order: string[] = [];
    const slow = (name: string, value: unknown) => vi.fn(async () => { order.push(`${name}:start`); await Promise.resolve(); order.push(`${name}:end`); return value; });
    await previewOf(reel({ clips: [clip()] }), BRAND, { getHeard: slow("heard", { words: HEARD, stressed: null, look: null }) as never, getScript: slow("script", SCRIPT) as never });
    expect(order.slice(0, 2)).toEqual(["heard:start", "script:start"]);
  });
  it("a clip whose words were all left out has no words, and is still a preview", async () => {
    const out = await previewOf(reel({ clips: [clip()] }), BRAND, deps({ getHeard: vi.fn(async () => ({ words: said("um honestly"), stressed: null, look: null })) }));
    expect(out).toMatchObject({ versionId: "v1", words: [], ranked: [] });
  });
  it("a clip not ranked yet has an empty ranking; a ranking never names a word that is not drawn", async () => {
    expect((await previewOf(reel({ clips: [clip()] }), BRAND, deps({ getHeard: vi.fn(async () => ({ words: HEARD, stressed: null, look: null })) })))?.ranked).toEqual([]);
    expect((await previewOf(reel({ clips: [clip()] }), BRAND, deps({ getHeard: vi.fn(async () => ({ words: HEARD, stressed: [9, 1, "x", 1], look: null })) })))?.ranked).toEqual([1]);
  });
  it("a clip never listened to has no preview when its reel has no end card", async () => {
    const none = reel({ clips: [clip()], finishSettings: { captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "none", useName: false } });
    expect(await previewOf(none, BRAND, deps({ getHeard: vi.fn(async () => ({ words: null, stressed: null, look: null })) }))).toBeNull();
    expect(await previewOf(none, BRAND, deps({ getHeard: vi.fn(async () => null) }))).toBeNull();
  });
  it("a clip never listened to still previews its end card, with no words (D742)", async () => {
    for (const kept of [{ words: null, stressed: [0], look: null }, null]) {
      expect(await previewOf(reel({ clips: [clip()] }), BRAND, deps({ getHeard: vi.fn(async () => kept) })))
        .toEqual({ versionId: "v1", clipUrl: "https://files/clip.mp4", words: [], ranked: [], look: null, transitions: null, end: { words: null, brandName: "DermDoc", logo: null } });
    }
  });
  it("the end card: the reel's words, the brand's name, and the logo from this origin, new with each logo", async () => {
    const WORDS = { line: "Sleep on it", button: "Shop now", where: "Nykaa" };
    const r = reel({ clips: [clip()], endWords: WORDS });
    const endOf = async (logoUrl: string | null) => (await previewOf(r, { name: "DermDoc", logoUrl }, deps()))?.end;
    expect(await endOf(null)).toEqual({ words: WORDS, brandName: "DermDoc", logo: null });
    const one = await endOf("https://files/a.png");
    expect(one?.logo).toMatch(new RegExp(`^/api/clients/${r.clientId}/logo/file\\?v=[0-9a-f]{8}$`));
    expect(await endOf("https://files/a.png")).toEqual(one);
    expect((await endOf("https://files/b.png"))?.logo).not.toBe(one?.logo);
  });
  it("a clip with no voice has a preview with no words", async () => {
    expect(await previewOf(reel({ clips: [clip()] }), BRAND, deps({ getHeard: vi.fn(async () => ({ words: [], stressed: null, look: null })) }))).toMatchObject({ words: [], ranked: [] });
  });
  it("a wide clip has no preview, and nothing is read", async () => {
    const d = deps();
    expect(await previewOf(reel({ clips: [clip({ shape: "16:9" })] }), BRAND, d)).toBeNull();
    expect(d.getHeard).not.toHaveBeenCalled();
  });
  it("only the newest ready clip is read, never an older version", async () => {
    const d = deps();
    const out = await previewOf(reel({ clips: [clip({ id: "v1" }), clip({ id: "v2", version: 2, videoUrl: "https://files/clip2.mp4" }), clip({ id: "g3", status: "failed", videoUrl: null, version: null })] }), BRAND, d);
    expect(out).toMatchObject({ versionId: "v2", clipUrl: "https://files/clip2.mp4" });
    expect(d.getHeard).toHaveBeenCalledTimes(1);
    expect(d.getHeard).toHaveBeenCalledWith("v2");
    expect(d.getScript).toHaveBeenCalledWith("v2");
  });
  it("a reel with no ready clip has no preview", async () => {
    expect(await previewOf(reel({ clips: [] }), BRAND, deps())).toBeNull();
  });
});
