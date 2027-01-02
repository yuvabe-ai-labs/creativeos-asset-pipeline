import { describe, expect, it } from "vitest";
import { SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import { reel } from "@/lib/reels/__tests__/fixtures";
import type { EndMade, EndWords, Reel, ReelClip } from "@/lib/reels/schema";
import { clipChoices, clipView, endPreview } from "../use-clip-view";
import { DEFAULT_TRANSITIONS, END_MISSING, FINISH_CHANGED, FINISH_OWES_TRANSITIONS, endHasLogo } from "@/lib/reels/constants";

const clip = (over: Partial<ReelClip>): ReelClip => ({
  id: "v1", status: "ready", error: null, modelId: SEEDANCE_MODEL_ID, shape: "9:16", seconds: 18, videoUrl: "https://x/v1.mp4",
  avatar: null, skipped: [], version: 1, finish: null, sent: null, steps: [], resolution: null, createdAt: "2026-12-22T10:00:00.000Z", ...over,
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
    const fin = (over: Partial<NonNullable<ReelClip["finish"]>>): ReelClip["finish"] => ({ status: "done", url: "https://x/v2-finished.mp4", steps: [], error: null, noVoice: false, faults: [], notes: [], madeWith: null, end: null, ...over });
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
  const fin = (over: Partial<Finish> = {}): Finish => ({ status: "done", url: "https://x/v2-finished.mp4", steps: [], error: null, noVoice: false, faults: [], notes: [], madeWith: { captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false }, end: null, ...over });
  const slam: Reel["finishSettings"] = { captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false };
  const of = (finish: ReelClip["finish"], over: Partial<ReelClip> = {}, finishSettings = slam, viewed: string | null = null) =>
    clipView(reel({ clips: [v1, { ...v2, finish, ...over }], finishSettings }), viewed).captions;

  it("is offered under the newest upright clip once it is finished: the reel's style, the finished one, and that they differ", () => {
    expect(of(fin())).toEqual({ offered: true, busy: false, chosen: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false, logo: "has", made: "highlight", changed: true, owed: false, line: FINISH_CHANGED, endMark: null });
  });
  it("is the same as the finished one until a tile is pressed", () => {
    expect(of(fin({ madeWith: slam }))).toMatchObject({ offered: true, chosen: "slam", made: "slam", changed: false });
  });
  it("a reel finished before caption styles counts as made in Highlight", () => {
    expect(of(fin({ madeWith: null }), {}, { captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false })).toMatchObject({ offered: true, made: "highlight", changed: false });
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
    expect(of(fin({ url: null, madeWith: { captionStyle: "none", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false } }), {}, { captionStyle: "none", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false })).toMatchObject({ offered: true, made: "none", changed: false });
  });

  it("a clip with no voice, or with every word left out, has nothing a style could change", () => {
    expect(of(fin({ url: null, noVoice: true }))).toMatchObject({ offered: true, chosen: "slam", made: "highlight", changed: false });
  });
  it("a reel finished with captions off changes when a style is chosen", () => {
    expect(of(fin({ url: null, madeWith: { captionStyle: "none", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false } }))).toMatchObject({ made: "none", changed: true });
  });
});

describe("the transition tiles of a reel's newest clip (D739)", () => {
  type Finish = NonNullable<ReelClip["finish"]>;
  const highlight = (transitions: Reel["finishSettings"]["transitions"]): Reel["finishSettings"] => ({ captionStyle: "highlight", transitions, endCard: "over", useName: false });
  const fin = (over: Partial<Finish> = {}): Finish => ({ status: "done", url: "https://x/v2-finished.mp4", steps: [], error: null, noVoice: false, faults: [], notes: [], madeWith: highlight(DEFAULT_TRANSITIONS), end: null, ...over });
  const of = (finish: ReelClip["finish"], finishSettings: Reel["finishSettings"]) => clipView(reel({ clips: [v1, { ...v2, finish }], finishSettings }), null).captions;

  it("a finished reel whose transitions were never chosen owes them while a tile is on (D740)", () => {
    expect(of(fin({ owesTransitions: true }), highlight(DEFAULT_TRANSITIONS))).toMatchObject({ changed: false, owed: true, line: FINISH_OWES_TRANSITIONS });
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

describe("the end card of a reel's newest clip (D742)", () => {
  type Finish = NonNullable<ReelClip["finish"]>;
  const words: EndWords = { line: "Kojic does the work.", button: "Shop now", where: "dermdoc.in" };
  const settings = (over: Partial<Reel["finishSettings"]> = {}): Reel["finishSettings"] => ({ captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false, ...over });
  const fin = (end: EndMade | null, madeWith = settings(), over: Partial<Finish> = {}): Finish => ({ status: "done", url: "https://x/v2-finished.mp4", steps: [], error: null, noVoice: false, faults: [], notes: [], madeWith, end, ...over });
  const made = (mark: "logo" | "name" = "logo"): EndMade => ({ state: "made", words, mark });
  const of = (finish: Finish, over: Partial<Reel> = {}) => clipView(reel({ clips: [{ ...v2, finish }], endWords: words, finishSettings: settings(), ...over }), null).captions;
  const noLogo = { name: "DermDoc", hasLogo: false };

  it("a reel finished before end cards is not changed and waits for nothing, whatever its brand, until a tile is pressed", () => {
    expect(of(fin(null), { endWords: null })).toMatchObject({ endCard: "over", logo: "has", changed: false });
    expect(of(fin(null), { endWords: null, brand: noLogo })).toMatchObject({ logo: "has", changed: false });
    // Nothing named at all, as such a reel was kept.
    const bare = { captionStyle: "highlight" } as Reel["finishSettings"];
    expect(of(fin(null, bare), { endWords: null, finishSettings: bare, brand: noLogo })).toMatchObject({ endCard: "over", useName: false, logo: "has", changed: false });
    expect(of(fin(null), { finishSettings: settings({ endCard: "card" }) }).changed).toBe(true);
    // Or a word is typed.
    expect(of(fin(null))).toMatchObject({ changed: true, line: FINISH_CHANGED });
  });
  it("a finish that waits for the logo: waiting, and nothing to finish again", () => {
    expect(of(fin({ state: "waiting" }), { brand: noLogo })).toMatchObject({ logo: "waiting", changed: false });
  });
  it("the brand has a logo by now: no card says it has none, and the reel can be finished again", () => {
    expect(of(fin({ state: "waiting" }))).toMatchObject({ logo: "has", changed: true });
  });
  it("after a skip it shows the brand's name, once it was made with it: until then it still waits", () => {
    const skipped = settings({ useName: true });
    expect(of(fin({ state: "waiting" }), { brand: noLogo, finishSettings: skipped })).toMatchObject({ logo: "waiting", useName: true, changed: true });
    for (const state of ["no-words", "failed"] as const) expect(of(fin({ state }, skipped), { brand: noLogo, finishSettings: skipped }).logo).toBe("has");
    expect(of(fin(made("name"), skipped), { brand: noLogo, finishSettings: skipped })).toMatchObject({ logo: "name", changed: false });
  });
  it("a skip counts only while the brand has no logo: once it has one, the reel can be finished again with it", () => {
    const skipped = settings({ useName: true });
    expect(of(fin(made("name"), skipped), { finishSettings: skipped })).toMatchObject({ logo: "has", useName: true, changed: true });
    expect(of(fin(made("logo"), skipped), { finishSettings: skipped })).toMatchObject({ logo: "has", changed: false });
  });
  it("None chosen while it waits: nothing waits any more, and Finish again is offered", () => {
    expect(of(fin({ state: "waiting" }), { brand: noLogo, finishSettings: settings({ endCard: "none" }) })).toMatchObject({ logo: "has", changed: true });
  });
  it("another look, or a word typed, changes it; the words it was made with do not", () => {
    expect(of(fin(made())).changed).toBe(false);
    expect(of(fin(made()), { finishSettings: settings({ endCard: "full" }) }).changed).toBe(true);
    expect(of(fin(made()), { endWords: { ...words, button: "Buy now" } }).changed).toBe(true);
  });
  it("the line over Finish again says what is true: a setting or a word, a logo the brand has by now, or no end card yet", () => {
    const skipped = settings({ useName: true });
    expect(of(fin(made())).line).toBeNull();
    expect(of(fin(made()), { endWords: { ...words, button: "Buy now" } }).line).toBe(FINISH_CHANGED);
    expect(of(fin({ state: "waiting" })).line).toBe(endHasLogo("DermDoc"));
    expect(endHasLogo("DermDoc")).toBe("DermDoc has a logo now. Finish again to put it on the end card.");
    expect(of(fin(made("name"), skipped), { finishSettings: skipped }).line).toBe(endHasLogo("DermDoc"));
    expect(of(fin({ state: "failed" })).line).toBe(END_MISSING);
    expect(END_MISSING).toBe("This reel has no end card yet. Finish again to add it.");
    // Both missing: the end card's line, and one press mends both.
    expect(of(fin({ state: "failed" }, settings(), { owesTransitions: true })).line).toBe(END_MISSING);
  });
  it("says what the finished end card was made with, once it is made", () => {
    expect(of(fin(made())).endMark).toBe("logo");
    expect(of(fin(made("name"))).endMark).toBe("name");
    expect(of(fin({ state: "waiting" })).endMark).toBeNull();
    expect(of(fin(null, settings(), { status: "working", url: null })).endMark).toBeNull();
  });
  it("words typed where none could be written offer Finish again", () => {
    expect(of(fin({ state: "no-words" }), { endWords: null }).changed).toBe(false);
    expect(of(fin({ state: "no-words" })).changed).toBe(true);
  });
  it("a clip with no captions is not changed by a style, and is by its end card", () => {
    const silent = fin({ state: "off" }, settings({ endCard: "none" }), { url: null, noVoice: true });
    expect(of(silent, { finishSettings: settings({ endCard: "none", captionStyle: "slam" }) }).changed).toBe(false);
    expect(of(silent, { finishSettings: settings({ endCard: "card" }) }).changed).toBe(true);
  });

  describe("what the preview draws of it", () => {
    const data = { words: null, brandName: "DermDoc", logo: "/api/clients/c1/logo/file?v=1" };
    const view = { endCard: "card" as const, useName: false };
    it("the look, the words as typed, and the brand's logo", () => {
      expect(endPreview(view, words, true, data)).toEqual({ kind: "card", words, mark: "logo", brandName: "DermDoc", logo: data.logo });
    });
    it("the brand's name only for a brand with no logo", () => {
      expect(endPreview({ ...view, useName: true }, words, false, { ...data, logo: null })?.mark).toBe("name");
      expect(endPreview({ ...view, useName: true }, words, true, data)?.mark).toBe("logo");
    });
    it("nothing with None, when a finish made now would wait for the logo, or with no line and no button", () => {
      expect(endPreview({ ...view, endCard: "none" }, words, true, data)).toBeNull();
      expect(endPreview(view, words, false, { ...data, logo: null })).toBeNull();
      expect(endPreview(view, { line: " ", button: "", where: "dermdoc.in" }, true, data)).toBeNull();
      expect(endPreview(view, { line: "", button: "Shop now", where: "" }, true, data)).not.toBeNull();
    });
  });
});

describe("clipChoices: what a clip's three dots hold (D736)", () => {
  type Finish = NonNullable<ReelClip["finish"]>;
  const fin = (over: Partial<Finish> = {}): Finish => ({ status: "done", url: "https://x/v1-finished.mp4", steps: [], error: null, noVoice: false, faults: [], notes: [], madeWith: null, end: null, ...over });
  const sent = { prompt: "p", pictures: [], avatarAt: null, writer: null, sheetAt: null, sheetMiss: null };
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
