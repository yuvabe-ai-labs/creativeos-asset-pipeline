import { describe, expect, it } from "vitest";
import { SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import { reel } from "@/lib/reels/__tests__/fixtures";
import type { Reel, ReelClip } from "@/lib/reels/schema";
import { clipChoices, clipView } from "../use-clip-view";
import { DEFAULT_TRANSITIONS } from "@/lib/reels/constants";

const clip = (over: Partial<ReelClip>): ReelClip => ({
  id: "v1", status: "ready", error: null, modelId: SEEDANCE_MODEL_ID, shape: "9:16", seconds: 18, videoUrl: "https://x/v1.mp4",
  avatar: null, skipped: [], version: 1, finish: null, sent: null, resolution: null, createdAt: "2026-12-22T10:00:00.000Z", ...over,
});
const v1 = clip({});
const v2 = clip({ id: "v2", version: 2, videoUrl: "https://x/v2.mp4" });
const making = clip({ id: "run-3", status: "making", videoUrl: null, version: null });
const failed = clip({ id: "run-2", status: "failed", error: "Could not make this clip.", videoUrl: null, version: null });

describe("clipView", () => {
  it("while a third clip is made: making, showing the newest ready one, two ready", () => {
    const view = clipView(reel({ clips: [v1, v2, making] }), null);
    expect(view.state).toBe("making");
    expect(view.shown?.id).toBe("v2");
    expect(view.newest?.id).toBe("run-3");
    expect(view.ready).toHaveLength(2);
  });
  it("with a failed newest and one ready: failed, showing the ready one", () => {
    const view = clipView(reel({ clips: [v1, failed] }), null);
    expect(view.state).toBe("failed");
    expect(view.shown?.id).toBe("v1");
    expect(view.canStep).toEqual({ earlier: false, later: false });
  });
  it("with only a failed clip: failed, nothing shown", () => {
    const view = clipView(reel({ clips: [failed] }), null);
    expect(view.state).toBe("failed");
    expect(view.shown).toBeNull();
  });
  it("opens on the newest ready clip, which can step only earlier", () => {
    const view = clipView(reel({ clips: [v1, v2] }), null);
    expect(view.state).toBe("ready");
    expect(view.shown?.id).toBe("v2");
    expect(view.canStep).toEqual({ earlier: true, later: false });
  });
  it("a viewed v1 shows v1, which can step only later", () => {
    const view = clipView(reel({ clips: [v1, v2] }), "v1");
    expect(view.shown?.id).toBe("v1");
    expect(view.canStep).toEqual({ earlier: false, later: true });
  });
  it("a viewed id that is not a ready clip falls back to the newest ready one", () => {
    expect(clipView(reel({ clips: [v1, v2] }), "gone").shown?.id).toBe("v2");
  });
  describe("the finished reel", () => {
    const fin = (over: Partial<NonNullable<ReelClip["finish"]>>): ReelClip["finish"] => ({ status: "done", url: "https://x/v2-finished.mp4", steps: [], error: null, noVoice: false, faults: [], notes: [], madeWith: null, ...over });
    it("plays the finished file once the finish is done, and the clip as made when asked", () => {
      const view = clipView(reel({ clips: [v1, { ...v2, finish: fin({}) }] }), null);
      expect(view.finish?.status).toBe("done");
      expect(view.playUrl(false)).toBe("https://x/v2-finished.mp4");
      expect(view.playUrl(true)).toBe("https://x/v2.mp4");
    });
    it("plays the clip as made while the finish is working, failed, or found no voice", () => {
      for (const finish of [fin({ status: "working", url: null }), fin({ status: "failed", url: null, error: "x" }), fin({ url: null, noVoice: true })]) {
        expect(clipView(reel({ clips: [{ ...v2, finish }] }), null).playUrl(false)).toBe("https://x/v2.mp4");
      }
    });
    it("knows the shown clip is the newest ready one, and that a stepped-to older one is not", () => {
      const r = reel({ clips: [{ ...v1, finish: fin({ status: "failed", url: null }) }, v2, failed] });
      expect(clipView(r, null).isNewest).toBe(true);
      const older = clipView(r, "v1");
      expect(older.isNewest).toBe(false);
      expect(older.finish?.status).toBe("failed");
    });
    it("has nothing to play and no finish with no ready clip", () => {
      const view = clipView(reel({ clips: [failed] }), null);
      expect(view.playUrl(false)).toBeNull();
      expect(view.finish).toBeNull();
      expect(view.isNewest).toBe(false);
    });
  });
});

describe("the caption style of a reel's newest clip (D734)", () => {
  type Finish = NonNullable<ReelClip["finish"]>;
  const fin = (over: Partial<Finish> = {}): Finish => ({ status: "done", url: "https://x/v2-finished.mp4", steps: [], error: null, noVoice: false, faults: [], notes: [], madeWith: { captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS }, ...over });
  const slam: Reel["finishSettings"] = { captionStyle: "slam", transitions: DEFAULT_TRANSITIONS };
  const of = (finish: ReelClip["finish"], over: Partial<ReelClip> = {}, finishSettings = slam, viewed: string | null = null) =>
    clipView(reel({ clips: [v1, { ...v2, finish, ...over }], finishSettings }), viewed).captions;

  it("is offered under the newest upright clip once it is finished: the reel's style, the finished one, and that they differ", () => {
    expect(of(fin())).toEqual({ offered: true, busy: false, chosen: "slam", transitions: DEFAULT_TRANSITIONS, made: "highlight", changed: true, owed: false });
  });
  it("is the same as the finished one until a tile is pressed", () => {
    expect(of(fin({ madeWith: slam }))).toMatchObject({ offered: true, chosen: "slam", made: "slam", changed: false });
  });
  it("a reel finished before caption styles counts as made in Highlight", () => {
    expect(of(fin({ madeWith: null }), {}, { captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS })).toMatchObject({ offered: true, made: "highlight", changed: false });
    expect(of(fin({ madeWith: null }))).toMatchObject({ made: "highlight", changed: true });
  });
  it("is not offered on an older version, a wide clip, or a clip with no finish", () => {
    expect(clipView(reel({ clips: [{ ...v1, finish: fin() }, { ...v2, finish: fin() }], finishSettings: slam }), "v1").captions.offered).toBe(false);
    expect(of(fin(), { shape: "16:9" }).offered).toBe(false);
    expect(of(null).offered).toBe(false);
  });
  it("is not offered while a first finish has not listened yet, and is once it has", () => {
    expect(of(fin({ status: "working", url: null, madeWith: null, steps: [{ key: "listen", result: null }] })).offered).toBe(false);
    expect(of(fin({ status: "working", url: null, madeWith: null, steps: [{ key: "listen", result: "48 words heard" }, { key: "check", result: null }] })))
      .toMatchObject({ offered: true, busy: true, made: null, changed: false });
  });
  it("while the reel is finished again: offered, busy, and nothing to compare yet", () => {
    expect(of(fin({ status: "working", url: null }))).toMatchObject({ offered: true, busy: true, made: null, changed: false });
  });
  it("a clip with no voice, or with every word left out, still has its tiles", () => {
    expect(of(fin({ url: null, noVoice: true })).offered).toBe(true);
  });
  it("a reel finished with captions off was made in None", () => {
    expect(of(fin({ url: null, madeWith: { captionStyle: "none", transitions: DEFAULT_TRANSITIONS } }), {}, { captionStyle: "none", transitions: DEFAULT_TRANSITIONS })).toMatchObject({ offered: true, made: "none", changed: false });
  });

  it("a clip with no voice, or with every word left out, has nothing a style could change", () => {
    expect(of(fin({ url: null, noVoice: true }))).toMatchObject({ offered: true, chosen: "slam", made: "highlight", changed: false });
  });
  it("a reel finished with captions off changes when a style is chosen", () => {
    expect(of(fin({ url: null, madeWith: { captionStyle: "none", transitions: DEFAULT_TRANSITIONS } }))).toMatchObject({ made: "none", changed: true });
  });
});

describe("the transition tiles of a reel's newest clip (D739)", () => {
  type Finish = NonNullable<ReelClip["finish"]>;
  const highlight = (transitions: Reel["finishSettings"]["transitions"]): Reel["finishSettings"] => ({ captionStyle: "highlight", transitions });
  const fin = (over: Partial<Finish> = {}): Finish => ({ status: "done", url: "https://x/v2-finished.mp4", steps: [], error: null, noVoice: false, faults: [], notes: [], madeWith: highlight(DEFAULT_TRANSITIONS), ...over });
  const of = (finish: ReelClip["finish"], finishSettings: Reel["finishSettings"]) => clipView(reel({ clips: [v1, { ...v2, finish }], finishSettings }), null).captions;

  it("a finished reel whose transitions were never chosen owes them while a tile is on (D740)", () => {
    expect(of(fin({ owesTransitions: true }), highlight(DEFAULT_TRANSITIONS))).toMatchObject({ changed: false, owed: true });
    expect(of(fin({ owesTransitions: true, madeWith: highlight([]) }), highlight([])).owed).toBe(false);
    expect(of(fin(), highlight(DEFAULT_TRANSITIONS)).owed).toBe(false);
    expect(of(fin({ owesTransitions: true, status: "working", url: null }), highlight(DEFAULT_TRANSITIONS)).owed).toBe(false);
  });
  it("the tiles it was made with, in another order: nothing changed", () => {
    expect(of(fin(), highlight(["dip", "zoom", "leak", "flash"]))).toMatchObject({ transitions: ["dip", "zoom", "leak", "flash"], changed: false });
  });
  it("a tile more, or one less: changed, also for a finished clip with no voice and no file", () => {
    expect(of(fin(), highlight(["flash", "leak", "zoom", "whip", "dip"])).changed).toBe(true);
    expect(of(fin(), highlight(["flash", "leak", "zoom"])).changed).toBe(true);
    expect(of(fin({ url: null, noVoice: true }), highlight(["flash", "leak", "zoom", "whip", "dip"])).changed).toBe(true);
    expect(of(fin({ url: null, noVoice: true }), highlight([])).changed).toBe(true);
  });
  it("a reel made before this part, with the four defaults: nothing changed", () => {
    // Neither its settings nor what it was made with name any transitions (Review Focus 1).
    const none = { captionStyle: "highlight" } as Reel["finishSettings"];
    expect(of(fin({ madeWith: none }), none)).toMatchObject({ transitions: DEFAULT_TRANSITIONS, changed: false });
    expect(of(fin({ madeWith: null }), none)).toMatchObject({ transitions: DEFAULT_TRANSITIONS, changed: false });
    expect(of(fin({ madeWith: null }), highlight(DEFAULT_TRANSITIONS)).changed).toBe(false);
  });
});

describe("clipChoices: what a clip's three dots hold (D736)", () => {
  type Finish = NonNullable<ReelClip["finish"]>;
  const fin = (over: Partial<Finish> = {}): Finish => ({ status: "done", url: "https://x/v1-finished.mp4", steps: [], error: null, noVoice: false, faults: [], notes: [], madeWith: null, ...over });
  const sent = { prompt: "p", pictures: [], avatarAt: null };
  const labels = (clips: ReelClip[], asMade = false, concept: string | null = null, settings?: Reel["finishSettings"]) =>
    clipChoices(clipView(reel({ clips, ...(settings ? { finishSettings: settings } : {}) }), null), asMade, concept).map((c) => c.label);

  it("a clip with nothing kept, no finished reel and no concept clip has nothing", () => {
    expect(labels([v1])).toEqual([]);
  });
  it("holds the prompt, the clip as it was made and the concept's clip, in that order", () => {
    const choices = clipChoices(clipView(reel({ clips: [clip({ sent, finish: fin() })] }), null), false, "https://x/concept.mp4");
    expect(choices).toEqual([
      { key: "prompt", label: "Prompt" },
      { key: "as-made", label: "Watch the clip as it was made" },
      { key: "concept", label: "Watch the original concept", href: "https://x/concept.mp4" },
    ]);
  });
  it("while the clip as made plays, the way back is named: the finished reel, or the preview once another style is chosen", () => {
    const done = clip({ finish: fin({ madeWith: { captionStyle: "highlight" } as Finish["madeWith"] }) });
    expect(labels([done], true)).toEqual(["Watch the finished reel"]);
    expect(labels([done], true, null, { captionStyle: "slam" } as Reel["finishSettings"])).toEqual(["Watch the preview"]);
  });
  it("no way to the clip as made when the finished reel has no file of its own, or is not done", () => {
    expect(labels([clip({ finish: fin({ url: null, noVoice: true }) })])).toEqual([]);
    expect(labels([clip({ finish: fin({ status: "working", url: null }) })])).toEqual([]);
  });
  it("while a clip is made only the concept's clip can be opened", () => {
    expect(labels([clip({ sent, finish: fin() }), making], false, "https://x/concept.mp4")).toEqual(["Watch the original concept"]);
  });
  it("a failed newest clip leaves the version on screen its own prompt", () => {
    expect(labels([clip({ sent }), failed])).toEqual(["Prompt"]);
  });
});
