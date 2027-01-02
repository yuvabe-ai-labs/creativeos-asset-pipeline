import { describe, expect, it, vi } from "vitest";
import type { ReelFinishRow } from "@/lib/db/types";
import { buildLines } from "../../../../../public/reel-finish/captions.mjs";
import { PILL } from "../../../../../public/reel-finish/end.mjs";
import { lineRect, placeLines } from "../../../../../public/reel-finish/place.mjs";
import { STYLE_RULES } from "../../../../../public/reel-finish/styles.mjs";
import { pickTransitions } from "../../../../../public/reel-finish/transitions.mjs";
import { DEFAULT_TRANSITIONS, END_LOGO_UNUSABLE, END_NOT_MADE, END_NO_WORDS, END_STEP_NOT_MADE, END_STEP_NO_WORDS, END_STEP_READY, END_STEP_WAITING, END_WORDS_NOT_KEPT, FINISH_NO_VOICE, PLACE_NOT_LOOKED, endWaiting, noteNoPlace, placeResult, transitionsNote, transitionsResult } from "../../constants";
import type { ClipLook, ClipTransitions, EndWords, FinishSettings, ShotText, TransitionKind } from "../../schema";
import { FinalFinishFailure, FinishNotHere } from "../errors";
import { runReelFinish, type FinishDeps, type FinishPayload } from "../run";

const payload: FinishPayload = { reelId: "r1", clientId: "c1", versionId: "v1", clipUrl: "https://files/clip.mp4", token: "t1" };
const row = (over: Partial<ReelFinishRow> = {}): ReelFinishRow => ({
  id: "f1", org_id: "o1", reel_id: "r1", version_id: "v1", status: "working", steps: [], words: null, output: null, error: null,
  faults: [], notes: [], trimmed: false, made_with: null, stressed: null, look: null, transitions: null,
  run_token: "t1", created_at: "", updated_at: "", ...over,
});
const words = Array.from({ length: 48 }, (_, i) => ({ text: `w${i}`, start: i * 0.4, end: i * 0.4 + 0.3 }));
const good = { width: 1080, height: 1920, seconds: 20.04, hasAudio: true };

function deps(over: Partial<FinishDeps> = {}): FinishDeps {
  return {
    getFinish: vi.fn(async () => row()),
    saveWords: vi.fn(async () => {}),
    setSteps: vi.fn(async () => {}),
    complete: vi.fn(async () => {}),
    getShots: vi.fn(async () => []),
    listen: vi.fn(async () => words),
    tmpDir: vi.fn(async () => "/tmp/finish"),
    download: vi.fn(async () => {}),
    measure: vi.fn(async () => good),
    buildPage: vi.fn(async () => {}),
    render: vi.fn(async () => ({ ok: true, seconds: 40, tail: "" })),
    upload: vi.fn(async () => "https://files/finished.mp4"),
    cleanUp: vi.fn(async () => {}),
    log: vi.fn(),
    getSettings: vi.fn(async () => HIGHLIGHT),
    getProductName: vi.fn(async () => "Calm Night Cream"),
    rank: vi.fn(async () => []),
    saveStressed: vi.fn(async () => {}),
    look: vi.fn(async () => EMPTY_LOOK),
    saveLook: vi.fn(async () => {}),
    cuts: vi.fn(async () => []),
    rankTransitions: vi.fn(async () => ({ ranked: [], order: [] })),
    saveTransitions: vi.fn(async () => {}),
    getEndInfo: vi.fn(async () => INFO),
    writeEndWords: vi.fn(async () => ({ line: "Wake up softer", button: "Shop now" })),
    saveEndWords: vi.fn(async () => true),
    fetchLogo: vi.fn(async () => "logo.png"),
    lastFrame: vi.fn(async () => "last.jpg"),
    ...over,
  };
}
/** The words kept on the reel, and a brand with a logo. */
const KEPT_WORDS: EndWords = { line: "Sleep on it", button: "Shop on Nykaa", where: "Nykaa" };
const INFO = { words: KEPT_WORDS as EndWords | null, brandName: "DermDoc", logoUrl: "https://files/logo.png" as string | null, where: "Purplle" };
const PLAIN = { notes: [], faults: [] };
/** What a finish with the end card's look None keeps of it. The tests of parts 1 to 5 finish without one. */
const OFF = { end: { state: "off" as const } };
/** Every transition tile off: the tests of parts 1 to 4 finish with captions alone, as they did. */
const NO_TILES: TransitionKind[] = [];
/** The script's shots, with only their spoken lines filled in. */
const shotsOf = (lines: string[]): ShotText[] => lines.map((line) => ({ line } as ShotText));
const HIGHLIGHT = { captionStyle: "highlight" as const, transitions: NO_TILES, endCard: "none" as const, useName: false };
const NONE_CHOSEN = { key: "stress", result: "None chosen" };
/** A clip looked at, with nothing found in it. */
const EMPTY_LOOK: ClipLook = { cuts: [], frames: [] };
const NOTHING = { key: "place", result: "Nothing in the way" };
const said = (text: string) => text.split(" ").map((t, i) => ({ text: t, start: i * 0.4, end: i * 0.4 + 0.3 }));
const order = (fn: unknown) => (fn as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0];

describe("finishing a reel's clip", () => {
  it("listens, renders, uploads and completes", async () => {
    const d = deps();
    expect(await runReelFinish(payload, d)).toBe("done");
    expect(d.listen).toHaveBeenCalledWith("https://files/clip.mp4");
    expect(d.buildPage).toHaveBeenCalledWith("/tmp/finish", expect.objectContaining({ seconds: 20.04, words }));
    expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4", PLAIN, { ...HIGHLIGHT, ...OFF });
    expect(d.setSteps).toHaveBeenLastCalledWith("v1", "t1", [{ key: "listen", result: "48 words heard" }, { key: "check", result: "No script kept with this clip" }, NONE_CHOSEN, NOTHING, { key: "render", result: "Done" }]);
  });
  it("says what it is doing now, one step at a time", async () => {
    const d = deps();
    await runReelFinish(payload, d);
    expect((d.setSteps as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[2])).toEqual([
      [{ key: "listen", result: null }],
      [{ key: "listen", result: "48 words heard" }, { key: "check", result: null }],
      [{ key: "listen", result: "48 words heard" }, { key: "check", result: "No script kept with this clip" }, { key: "stress", result: null }],
      [{ key: "listen", result: "48 words heard" }, { key: "check", result: "No script kept with this clip" }, NONE_CHOSEN, { key: "place", result: null }],
      [{ key: "listen", result: "48 words heard" }, { key: "check", result: "No script kept with this clip" }, NONE_CHOSEN, NOTHING, { key: "render", result: null }],
      [{ key: "listen", result: "48 words heard" }, { key: "check", result: "No script kept with this clip" }, NONE_CHOSEN, NOTHING, { key: "render", result: "Done" }],
    ]);
  });
  it("does not listen twice: words already on the row are used", async () => {
    const d = deps({ getFinish: vi.fn(async () => row({ words })) });
    expect(await runReelFinish(payload, d)).toBe("done");
    expect(d.listen).not.toHaveBeenCalled();
    expect(d.saveWords).not.toHaveBeenCalled();
  });
  it("saves the words before the render starts", async () => {
    const d = deps();
    await runReelFinish(payload, d);
    expect(d.saveWords).toHaveBeenCalledWith("v1", "t1", words);
    expect(order(d.saveWords)).toBeLessThan(order(d.render));
  });
  it("one word is said as one word", async () => {
    const d = deps({ listen: vi.fn(async () => words.slice(0, 1)) });
    await runReelFinish(payload, d);
    expect(d.setSteps).toHaveBeenLastCalledWith("v1", "t1", [{ key: "listen", result: "1 word heard" }, { key: "check", result: "No script kept with this clip" }, NONE_CHOSEN, NOTHING, { key: "render", result: "Done" }]);
  });
  it("a clip with no voice is done with no file and no render", async () => {
    const d = deps({ listen: vi.fn(async () => []) });
    expect(await runReelFinish(payload, d)).toBe("no-voice");
    expect(d.saveWords).toHaveBeenCalledWith("v1", "t1", []);
    expect(d.render).not.toHaveBeenCalled();
    expect(d.upload).not.toHaveBeenCalled();
    expect(d.complete).toHaveBeenCalledWith("v1", "t1", null, PLAIN, { ...HIGHLIGHT, ...OFF });
    expect(d.setSteps).toHaveBeenLastCalledWith("v1", "t1", [{ key: "listen", result: "No voice heard" }]);
  });
  it("stops quietly when a newer run holds the row", async () => {
    const d = deps({ getFinish: vi.fn(async () => null) });
    expect(await runReelFinish(payload, d)).toBe("replaced");
    for (const fn of [d.listen, d.saveWords, d.setSteps, d.render, d.upload, d.complete]) expect(fn).not.toHaveBeenCalled();
  });
  it("a speech service that answered with an error is final", async () => {
    const d = deps({ listen: vi.fn(async () => { throw new FinalFinishFailure("422"); }) });
    await expect(runReelFinish(payload, d)).rejects.toBeInstanceOf(FinalFinishFailure);
    expect(d.render).not.toHaveBeenCalled();
    expect(d.complete).not.toHaveBeenCalled();
  });
  it("a render that failed throws with its output", async () => {
    const d = deps({ render: vi.fn(async () => ({ ok: false, seconds: 3, tail: "boom" })) });
    await expect(runReelFinish(payload, d)).rejects.toThrow(/boom/);
    expect(d.upload).not.toHaveBeenCalled();
    expect(d.complete).not.toHaveBeenCalled();
  });
  it("a file with no sound is a failure, and is not kept", async () => {
    const measure = vi.fn().mockResolvedValueOnce(good).mockResolvedValueOnce({ ...good, hasAudio: false });
    const d = deps({ measure });
    await expect(runReelFinish(payload, d)).rejects.toThrow(/no sound/);
    expect(d.upload).not.toHaveBeenCalled();
  });
  it("clears its folder whether it worked or not", async () => {
    const ok = deps();
    await runReelFinish(payload, ok);
    expect(ok.cleanUp).toHaveBeenCalledWith("/tmp/finish");
    const bad = deps({ render: vi.fn(async () => ({ ok: false, seconds: 3, tail: "boom" })) });
    await runReelFinish(payload, bad).catch(() => {});
    expect(bad.cleanUp).toHaveBeenCalledWith("/tmp/finish");
  });
  it("words heard but never saved: final, and the clip was listened to once (rule 12)", async () => {
    const d = deps({ saveWords: vi.fn(async () => { throw new Error("database down"); }) });
    await expect(runReelFinish(payload, d)).rejects.toBeInstanceOf(FinalFinishFailure);
    expect(d.listen).toHaveBeenCalledTimes(1);
    expect(d.saveWords).toHaveBeenCalledTimes(3);
    expect(d.render).not.toHaveBeenCalled();
  });
  it("a save of the words that fails once is tried again in place, without listening again", async () => {
    const saveWords = vi.fn(async () => {}).mockRejectedValueOnce(new Error("blip"));
    const d = deps({ saveWords });
    expect(await runReelFinish(payload, d)).toBe("done");
    expect(d.listen).toHaveBeenCalledTimes(1);
    expect(saveWords).toHaveBeenCalledTimes(2);
  });

  describe("the check (D732)", () => {
    const SCRIPT = ["Try DermDoc today"];
    const LEFT_OUT = { key: "taken-out", text: '"um" was left out of the captions, because it is not in the script.' };
    const steps = (d: FinishDeps) => (d.setSteps as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[2] as Array<{ key: string; result: string | null }>);
    const withWords = (text: string, over: Partial<ReelFinishRow> = {}) => deps({ getFinish: vi.fn(async () => row({ words: said(text), ...over })), getShots: vi.fn(async () => shotsOf(SCRIPT)) });

    it("captions take the script's spelling, from the script the clip was made from", async () => {
      const d = deps({ listen: vi.fn(async () => said("try dermdoc today")), getShots: vi.fn(async () => shotsOf(SCRIPT)) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.getShots).toHaveBeenCalledWith("v1");
      expect(d.buildPage).toHaveBeenCalledWith("/tmp/finish", expect.objectContaining({ words: said("Try DermDoc today") }));
      // What was heard is what is kept: the spelling is worked out again each time.
      expect(d.saveWords).toHaveBeenCalledWith("v1", "t1", said("try dermdoc today"));
    });
    it("a word that is not in the script is left out of the captions by itself, and the reel says so", async () => {
      const d = withWords("try um dermdoc today");
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.listen).not.toHaveBeenCalled();
      const [, built] = (d.buildPage as ReturnType<typeof vi.fn>).mock.calls[0] as [string, { words: Array<{ text: string; start: number }> }];
      expect(built.words.map((w) => w.text)).toEqual(["Try", "DermDoc", "today"]);
      expect(built.words.map((w) => w.start)).toEqual([0, 0.8, 1.2000000000000002]); // each word keeps its own time
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4", { notes: [LEFT_OUT], faults: [] }, { ...HIGHLIGHT, ...OFF });
    });
    it("while it works, a line says what was found and that it is being removed", async () => {
      const d = withWords("try um honestly dermdoc today");
      await runReelFinish(payload, d);
      expect(steps(d).at(-1)).toEqual([
        { key: "listen", result: "5 words heard" },
        { key: "check", result: 'Found "um" and "honestly", not in the script. Removing them.' },
        NONE_CHOSEN,
        NOTHING,
        { key: "render", result: "Done" },
      ]);
    });
    it("a clean clip says every word is in the script", async () => {
      const d = withWords("try dermdoc today");
      await runReelFinish(payload, d);
      expect(steps(d).at(-1)?.[1]).toEqual({ key: "check", result: "Every word is in the script" });
    });
    it("captions that are all outside the script: nothing is left to lay over the clip", async () => {
      const d = withWords("um honestly");
      expect(await runReelFinish(payload, d)).toBe("no-voice");
      expect(d.render).not.toHaveBeenCalled();
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", null, { notes: [{ key: "taken-out", text: '"um" and "honestly" were left out of the captions, because they are not in the script.' }], faults: [] }, { ...HIGHLIGHT, ...OFF });
    });
    it("a caption too brief to read is only noted", async () => {
      const blink = [{ text: "Wow.", start: 1, end: 1.1 }, { text: "soft", start: 1.2, end: 1.5 }, { text: "skin", start: 3, end: 3.6 }];
      const d = deps({ listen: vi.fn(async () => blink) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4",
        { notes: [{ key: "too-brief", text: "One caption is on screen too briefly to read." }], faults: [] }, { ...HIGHLIGHT, ...OFF });
    });
    it("a word timed after the clip's end is never drawn", async () => {
      const late = [...said("try dermdoc today"), { text: "bye", start: 25, end: 25.3 }];
      const d = deps({ listen: vi.fn(async () => late), getShots: vi.fn(async () => shotsOf(SCRIPT)) });
      await runReelFinish(payload, d);
      expect(d.buildPage).toHaveBeenCalledWith("/tmp/finish", expect.objectContaining({ words: said("Try DermDoc today") }));
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4", PLAIN, { ...HIGHLIGHT, ...OFF });
    });
    it("a clip kept with no script (an older clip) is finished as before: nothing is respelt, nothing is found", async () => {
      const d = deps({ listen: vi.fn(async () => said("anything um at all")) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.buildPage).toHaveBeenCalledWith("/tmp/finish", expect.objectContaining({ words: said("anything um at all") }));
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4", PLAIN, { ...HIGHLIGHT, ...OFF });
    });
  });

  describe("the reel's caption style (D734)", () => {
    const SCRIPT = ["My night routine always ends with this kojic cream tonight"];
    const TEN = said("my night routine always ends with this kojic cream tonight");
    const styled = (captionStyle: "none" | "highlight" | "karaoke" | "slam" | "editorial", over: Partial<FinishDeps> = {}, rowOver: Partial<ReelFinishRow> = {}) =>
      deps({ getFinish: vi.fn(async () => row({ words: TEN, ...rowOver })), getShots: vi.fn(async () => shotsOf(SCRIPT)), getSettings: vi.fn(async () => ({ captionStyle, transitions: NO_TILES, endCard: "none" as const, useName: false })), ...over });
    const built = (d: FinishDeps) => (d.buildPage as ReturnType<typeof vi.fn>).mock.calls[0][1] as { style: string; stressed: number[] };

    it("reads the reel's own style, and the page is built in it", async () => {
      const d = styled("slam");
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.getSettings).toHaveBeenCalledWith("r1");
      expect(built(d).style).toBe("slam");
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4", PLAIN, { captionStyle: "slam", transitions: NO_TILES, endCard: "none" as const, useName: false, ...OFF });
    });
    it("None is done at once: no listening, no model, no file, and it says what it was made with", async () => {
      const d = deps({ getSettings: vi.fn(async () => ({ captionStyle: "none" as const, transitions: NO_TILES, endCard: "none" as const, useName: false })) });
      expect(await runReelFinish(payload, d)).toBe("done");
      for (const fn of [d.listen, d.saveWords, d.rank, d.download, d.render, d.upload, d.setSteps]) expect(fn).not.toHaveBeenCalled();
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", null, PLAIN, { captionStyle: "none", transitions: NO_TILES, endCard: "none" as const, useName: false, ...OFF });
    });
    it("asks for the ranking once, with the words as drawn, the script and the product, and keeps it", async () => {
      const rank = vi.fn(async () => [7, 8, 1]);
      const d = styled("karaoke", { rank });
      await runReelFinish(payload, d);
      expect(rank).toHaveBeenCalledTimes(1);
      expect(rank).toHaveBeenCalledWith({ words: said("My night routine always ends with this kojic cream tonight"), lines: SCRIPT, product: "Calm Night Cream", recordFor: { orgId: "o1", clientId: "c1" } });
      expect(d.saveStressed).toHaveBeenCalledWith("v1", "t1", [7, 8, 1]);
      expect(order(d.saveStressed)).toBeLessThan(order(d.render));
    });
    it("code picks from the ranking on the lines of the chosen style: one a line, one word in five", async () => {
      // Karaoke breaks these ten words as [0..4] [5..9]: 7 and 8 share a line, so 8 gives way to 1.
      const d = styled("karaoke", { rank: vi.fn(async () => [7, 8, 1]) });
      await runReelFinish(payload, d);
      expect(built(d).stressed).toEqual([1, 7]);
      expect(d.setSteps).toHaveBeenLastCalledWith("v1", "t1", expect.arrayContaining([{ key: "stress", result: "2 chosen" }]));
    });
    it("a ranking already kept is not asked for again (Finish again, Try again)", async () => {
      const d = styled("slam", {}, { stressed: [7, 1] });
      await runReelFinish(payload, d);
      expect(d.rank).not.toHaveBeenCalled();
      expect(d.saveStressed).not.toHaveBeenCalled();
      expect(built(d).stressed).toEqual([1, 7]);
    });
    it("a kept ranking of none is still a ranking: not asked again", async () => {
      const d = styled("slam", {}, { stressed: [] });
      await runReelFinish(payload, d);
      expect(d.rank).not.toHaveBeenCalled();
      expect(built(d).stressed).toEqual([]);
    });
    it("a ranking that fails never fails the finish: no stressed words, nothing kept, so the next finish asks again", async () => {
      const d = styled("editorial", { rank: vi.fn(async () => { throw new Error("503"); }) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(built(d).stressed).toEqual([]);
      expect(d.saveStressed).not.toHaveBeenCalled();
      expect(d.log).toHaveBeenCalledWith(expect.stringContaining("ranking"), expect.objectContaining({ error: "503" }));
    });
    it("a ranking that cannot be kept does not fail the finish either", async () => {
      const d = styled("editorial", { rank: vi.fn(async () => [7]), saveStressed: vi.fn(async () => { throw new Error("database down"); }) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(built(d).stressed).toEqual([7]);
    });
    it("the lines run in order: listen, check, stress, place, render", async () => {
      const d = styled("highlight", { getFinish: vi.fn(async () => row()), listen: vi.fn(async () => TEN), rank: vi.fn(async () => [7]) });
      await runReelFinish(payload, d);
      const last = (d.setSteps as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[2] as Array<{ key: string; result: string }>;
      expect(last.map((s) => s.key)).toEqual(["listen", "check", "stress", "place", "render"]);
      expect(last[2].result).toBe("1 chosen");
    });
    it("a clip left with fewer than five words still gets at most one stressed word", async () => {
      const d = deps({ getFinish: vi.fn(async () => row({ words: said("shop on purplle") })), rank: vi.fn(async () => [2, 0]) });
      await runReelFinish(payload, d);
      expect(built(d).stressed).toEqual([2]);
    });
    it("a word too long for the frame at the smallest size is drawn there, and a line says so", async () => {
      const long = [{ text: "Dermatologicallytested", start: 0, end: 0.6 }, { text: "cream", start: 0.7, end: 1 }];
      const d = deps({ getFinish: vi.fn(async () => row({ words: long })), getSettings: vi.fn(async () => ({ captionStyle: "slam" as const, transitions: NO_TILES, endCard: "none" as const, useName: false })) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4",
        { notes: [{ key: "too-wide", text: '"Dermatologicallytested" is too long for the frame, so it is drawn at the smallest caption size.' }], faults: [] }, { captionStyle: "slam", transitions: NO_TILES, endCard: "none" as const, useName: false, ...OFF });
    });
    it("a clip with no voice says what it was made with", async () => {
      const d = deps({ listen: vi.fn(async () => []), getSettings: vi.fn(async () => ({ captionStyle: "karaoke" as const, transitions: NO_TILES, endCard: "none" as const, useName: false })) });
      expect(await runReelFinish(payload, d)).toBe("no-voice");
      expect(d.rank).not.toHaveBeenCalled();
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", null, PLAIN, { captionStyle: "karaoke", transitions: NO_TILES, endCard: "none" as const, useName: false, ...OFF });
    });
  });

  describe("keeping captions off faces and the product (D738)", () => {
    const TEN = said("my night routine always ends with this kojic cream tonight");
    /** A face right where a low caption sits, in every frame of the first four seconds. */
    const LOW_FACE = { kind: "face" as const, x: 300, y: 1300, w: 480, h: 300 };
    const FACE_LOOK: ClipLook = { cuts: [], frames: Array.from({ length: 8 }, (_, i) => ({ t: i / 2, found: [LOW_FACE] })) };
    /** Three faces stacked the height of the whole band: wherever a line goes, it covers a tenth of one. */
    const WALL = [220, 650, 1080].map((y) => ({ kind: "face" as const, x: 240, y, w: 600, h: 430 }));
    const WALL_LOOK: ClipLook = { cuts: [], frames: Array.from({ length: 8 }, (_, i) => ({ t: i / 2, found: WALL })) };
    const placing = (over: Partial<FinishDeps> = {}, rowOver: Partial<ReelFinishRow> = {}) => deps({ getFinish: vi.fn(async () => row({ words: TEN, ...rowOver })), ...over });
    const steps = (d: FinishDeps) => (d.setSteps as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[2] as Array<{ key: string; result: string | null }>);
    const builtWith = (d: FinishDeps) => (d.buildPage as ReturnType<typeof vi.fn>).mock.calls[0][1] as { look: ClipLook | null };
    /** What the page will do with this look, worked out with the page's own functions. */
    const placedFor = (look: ClipLook, style: "highlight" | "karaoke" = "highlight") => {
      const lines = buildLines(TEN, good.seconds, STYLE_RULES[style]);
      return placeLines({ lines, rects: lines.map((l) => lineRect(l, TEN, STYLE_RULES[style], [])), look, clipSeconds: good.seconds });
    };

    it("looks at the clip once the words to stress are chosen, and says how many shots were moved", async () => {
      const d = placing({ look: vi.fn(async () => FACE_LOOK) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.look).toHaveBeenCalledTimes(1);
      expect(d.look).toHaveBeenCalledWith({ clipFile: expect.stringMatching(/clip\.mp4$/), dir: "/tmp/finish", product: "Calm Night Cream", recordFor: { orgId: "o1", clientId: "c1" } });
      const placed = placedFor(FACE_LOOK);
      expect(placed).toMatchObject({ shots: 1, moved: 1, off: 0 });
      expect(steps(d).at(-1)?.[3]).toEqual({ key: "place", result: placeResult(placed.moved, placed.shots, placed.off) });
      expect(steps(d).at(-1)?.[3].result).toBe("Moved in 1 of 1 shot");
      // While it looks, the line says what it is doing.
      expect(steps(d)).toContainEqual([expect.anything(), expect.anything(), expect.anything(), { key: "place", result: null }]);
    });
    it("counts on the lines of the reel's own style", async () => {
      const d = placing({ look: vi.fn(async () => FACE_LOOK), getSettings: vi.fn(async () => ({ captionStyle: "karaoke" as const, transitions: NO_TILES, endCard: "none" as const, useName: false })) });
      await runReelFinish(payload, d);
      const placed = placedFor(FACE_LOOK, "karaoke");
      expect(steps(d).at(-1)?.[3]).toEqual({ key: "place", result: placeResult(placed.moved, placed.shots, placed.off) });
    });
    it("keeps a fresh look before the page is built, and hands it to the page", async () => {
      const d = placing({ look: vi.fn(async () => FACE_LOOK) });
      await runReelFinish(payload, d);
      expect(d.saveLook).toHaveBeenCalledWith("v1", "t1", FACE_LOOK);
      expect(order(d.saveLook)).toBeLessThan(order(d.buildPage));
      expect(builtWith(d).look).toEqual(FACE_LOOK);
    });
    it("looks before the page is built: building the page moves the clip's file", async () => {
      const d = placing();
      await runReelFinish(payload, d);
      expect(order(d.look)).toBeLessThan(order(d.buildPage));
    });
    it("a look kept on the row is used, and the clip is not looked at again (a second attempt, Finish again, Try again)", async () => {
      const d = placing({}, { look: FACE_LOOK });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.look).not.toHaveBeenCalled();
      expect(d.saveLook).not.toHaveBeenCalled();
      expect(builtWith(d).look).toEqual(FACE_LOOK);
      expect(steps(d).at(-1)?.[3].result).toBe("Moved in 1 of 1 shot");
    });
    it("a kept look of nothing found is still a look: not asked again", async () => {
      const d = placing({}, { look: { cuts: [], frames: [] } });
      await runReelFinish(payload, d);
      expect(d.look).not.toHaveBeenCalled();
      expect(steps(d).at(-1)?.[3]).toEqual(NOTHING);
    });
    it("a kept look is cleaned before it is used", async () => {
      const dirty = { cuts: ["x"], frames: [{ t: 0, found: [LOW_FACE, { kind: "hand", x: 0, y: 0, w: 9, h: 9 }] }] };
      const d = placing({}, { look: dirty });
      await runReelFinish(payload, d);
      expect(builtWith(d).look).toEqual({ cuts: [], frames: [{ t: 0, found: [LOW_FACE] }] });
    });
    it("a look that fails never fails the finish: captions stay at home, the line says so, nothing is kept", async () => {
      const d = placing({ look: vi.fn(async () => { throw new Error("503"); }) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(builtWith(d).look).toBeNull();
      expect(steps(d).at(-1)?.[3]).toEqual({ key: "place", result: PLACE_NOT_LOOKED });
      expect(d.saveLook).not.toHaveBeenCalled();
      expect(d.log).toHaveBeenCalledWith(expect.stringContaining("look"), expect.objectContaining({ error: "503" }));
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4", PLAIN, { ...HIGHLIGHT, ...OFF });
    });
    it("a look that cannot be kept does not fail the finish either: it is still applied", async () => {
      const d = placing({ look: vi.fn(async () => FACE_LOOK), saveLook: vi.fn(async () => { throw new Error("database down"); }) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(builtWith(d).look).toEqual(FACE_LOOK);
      expect(d.log).toHaveBeenCalledWith(expect.stringContaining("look"), expect.objectContaining({ error: "database down" }));
    });
    it("a shot with no clear place is finished without its captions, and a line under the reel says so", async () => {
      const d = placing({ look: vi.fn(async () => WALL_LOOK) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(placedFor(WALL_LOOK)).toMatchObject({ shots: 1, moved: 0, off: 1 });
      expect(steps(d).at(-1)?.[3].result).toBe("Left off in 1 of 1 shot");
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4", { notes: [{ key: "no-place", text: noteNoPlace(1) }], faults: [] }, { ...HIGHLIGHT, ...OFF });
    });
    it("the clip is never looked at when nothing will be laid over it: captions off, no voice, every word left out", async () => {
      const off = deps({ getSettings: vi.fn(async () => ({ captionStyle: "none" as const, transitions: DEFAULT_TRANSITIONS, endCard: "none" as const, useName: false })) });
      const silent = deps({ listen: vi.fn(async () => []) });
      const allOut = deps({ getFinish: vi.fn(async () => row({ words: said("um honestly") })), getShots: vi.fn(async () => shotsOf(["Try DermDoc today"])) });
      for (const d of [off, silent, allOut]) {
        await runReelFinish(payload, d);
        expect(d.look).not.toHaveBeenCalled();
        expect(d.saveLook).not.toHaveBeenCalled();
      }
    });
  });

  describe("transitions over the cuts (D739)", () => {
    const LINES = ["Meet DermDoc.", "Your skin friend.", "Try it today."];
    /** Three sentences: one has just ended at 0.7 s and at 1.9 s, so neither cut is mid-sentence. */
    const SAID = said("Meet DermDoc. Your skin friend. Try it today.");
    const CUTS = [0.7, 1.9];
    const RANKING = { ranked: [["flash"], ["leak", "dip"]] as TransitionKind[][], order: [1, 0] };
    const TILES = { captionStyle: "highlight" as const, transitions: DEFAULT_TRANSITIONS, endCard: "none" as const, useName: false };
    const OFF_TILES = { captionStyle: "none" as const, transitions: DEFAULT_TRANSITIONS, endCard: "none" as const, useName: false };
    const KEPT: ClipTransitions = { cuts: CUTS, shots: 3, ...RANKING };
    const moving = (over: Partial<FinishDeps> = {}, rowOver: Partial<ReelFinishRow> = {}) => deps({
      getFinish: vi.fn(async () => row({ words: SAID, ...rowOver })), getShots: vi.fn(async () => shotsOf(LINES)),
      getSettings: vi.fn(async () => TILES), cuts: vi.fn(async () => CUTS), rankTransitions: vi.fn(async () => RANKING), ...over,
    });
    const lastSteps = (d: FinishDeps) => (d.setSteps as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[2] as Array<{ key: string; result: string | null }>;
    const stepOf = (d: FinishDeps, key: string) => lastSteps(d).find((s) => s.key === key)?.result;
    const built = (d: FinishDeps) => (d.buildPage as ReturnType<typeof vi.fn>).mock.calls[0][1] as { words: unknown[]; style: string; transitions: unknown };
    const saved = (d: FinishDeps) => (d.saveTransitions as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[2] as ClipTransitions);
    const completed = (d: FinishDeps) => (d.complete as ReturnType<typeof vi.fn>).mock.calls[0] as [string, string, string | null, { notes: Array<{ key: string; text: string }> }, unknown];

    it("captions on, tiles on: the steps run listen, check, stress, place, transitions, render, and the page gets code's pick", async () => {
      const d = moving({ listen: vi.fn(async () => SAID) }, { words: null });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(lastSteps(d).map((s) => s.key)).toEqual(["listen", "check", "stress", "place", "transitions", "render"]);
      const picked = pickTransitions({ kept: KEPT, allowed: DEFAULT_TRANSITIONS, words: SAID });
      expect(picked.perCut).toEqual([null, "leak"]);
      expect(built(d).transitions).toEqual({ cuts: CUTS, perCut: picked.perCut });
      expect(stepOf(d, "transitions")).toBe(transitionsResult(1, 2, "ok"));
      const [, , url, found, madeWith] = completed(d);
      expect(url).toBe("https://files/finished.mp4");
      expect(found.notes).toContainEqual({ key: "transitions", text: transitionsNote([null, "leak"], "ok") });
      expect(madeWith).toEqual({ ...TILES, ...OFF });
      // While it works, the line says what it is doing.
      expect((d.setSteps as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[2])).toContainEqual([
        expect.anything(), expect.anything(), expect.anything(), expect.anything(), { key: "transitions", result: null }]);
    });
    it("captions off, a tile on: the clip is listened to and recorded with transitions only (Review Focus 2)", async () => {
      const d = moving({ getFinish: vi.fn(async () => row()), listen: vi.fn(async () => SAID), getSettings: vi.fn(async () => OFF_TILES) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.listen).toHaveBeenCalledTimes(1);
      expect(d.saveWords).toHaveBeenCalledWith("v1", "t1", SAID);
      expect(lastSteps(d).map((s) => s.key)).toEqual(["listen", "transitions", "render"]);
      expect(built(d)).toMatchObject({ style: "none", words: [], transitions: { cuts: CUTS, perCut: [null, "leak"] } });
      for (const fn of [d.rank, d.look]) expect(fn).not.toHaveBeenCalled();
      const [, , url, found] = completed(d);
      expect(url).toBe("https://files/finished.mp4");
      expect(found.notes.map((n) => n.key)).not.toContain("no-voice");
    });
    it("captions off: the mid-sentence rule still uses the words heard, though none is drawn", async () => {
      // No sentence ends before either cut: both are mid-sentence, so both stay plain.
      const d = moving({ getFinish: vi.fn(async () => row({ words: said("meet dermdoc your skin friend try it today") })), getShots: vi.fn(async () => shotsOf(["Meet DermDoc", "Your skin friend", "Try it today"])), getSettings: vi.fn(async () => OFF_TILES) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.buildPage).not.toHaveBeenCalled();
      expect(completed(d)[2]).toBeNull();
      expect(stepOf(d, "transitions")).toBe(transitionsResult(0, 2, "ok"));
    });
    it("no voice, a tile on, two cuts for three shots: a file is made with transitions, and a line says there are no captions", async () => {
      const d = moving({ getFinish: vi.fn(async () => row()), listen: vi.fn(async () => []) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(lastSteps(d).map((s) => s.key)).toEqual(["listen", "transitions", "render"]);
      expect(built(d)).toMatchObject({ words: [], transitions: { cuts: CUTS, perCut: [null, "leak"] } });
      const [, , url, found] = completed(d);
      expect(url).toBe("https://files/finished.mp4");
      expect(found.notes).toContainEqual({ key: "no-voice", text: FINISH_NO_VOICE });
    });
    it("captions off and every tile off: nothing is listened to, measured or built", async () => {
      const d = moving({ getFinish: vi.fn(async () => row()), getSettings: vi.fn(async () => ({ captionStyle: "none" as const, transitions: NO_TILES, endCard: "none" as const, useName: false })) });
      expect(await runReelFinish(payload, d)).toBe("done");
      for (const fn of [d.listen, d.download, d.measure, d.cuts, d.rankTransitions, d.buildPage, d.render]) expect(fn).not.toHaveBeenCalled();
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", null, PLAIN, { captionStyle: "none", transitions: NO_TILES, endCard: "none" as const, useName: false, ...OFF });
    });
    it("no voice and every cut plain: no file, no render, and it reads as no voice", async () => {
      const d = moving({ getFinish: vi.fn(async () => row()), listen: vi.fn(async () => []), rankTransitions: vi.fn(async () => ({ ranked: [[], []] as TransitionKind[][], order: [0, 1] })) });
      expect(await runReelFinish(payload, d)).toBe("no-voice");
      for (const fn of [d.buildPage, d.render, d.upload]) expect(fn).not.toHaveBeenCalled();
      expect(completed(d)[2]).toBeNull();
      expect(stepOf(d, "transitions")).toBe(transitionsResult(0, 2, "ok"));
      // The board says the clip has no voice, once, beside the line about its cuts.
      const notes = completed(d)[3].notes;
      expect(notes.filter((n) => n.key === "no-voice")).toEqual([{ key: "no-voice", text: FINISH_NO_VOICE }]);
    });
    it("words heard but all left out, a tile on: the line says they were left out, never that there is no voice", async () => {
      const d = moving({}, { words: said("um honestly") });
      await runReelFinish(payload, d);
      const keys = completed(d)[3].notes.map((n) => n.key);
      expect(keys).toContain("taken-out");
      expect(keys).not.toContain("no-voice");
    });
    it("a kept answer is used: the cuts are not measured and the model is not asked (Review Focus 5)", async () => {
      const d = moving({}, { transitions: KEPT });
      expect(await runReelFinish(payload, d)).toBe("done");
      for (const fn of [d.cuts, d.rankTransitions, d.saveTransitions]) expect(fn).not.toHaveBeenCalled();
      expect(built(d).transitions).toEqual({ cuts: CUTS, perCut: [null, "leak"] });
    });
    it("cuts kept but not ranked: the model is asked once and the answer is kept before the page is built", async () => {
      const d = moving({}, { transitions: { cuts: CUTS, shots: 3, ranked: null, order: [] } });
      await runReelFinish(payload, d);
      expect(d.cuts).not.toHaveBeenCalled();
      expect(d.rankTransitions).toHaveBeenCalledTimes(1);
      expect(d.rankTransitions).toHaveBeenCalledWith({ shots: shotsOf(LINES), cuts: CUTS, product: "Calm Night Cream", recordFor: { orgId: "o1", clientId: "c1" } });
      expect(saved(d)).toEqual([KEPT]);
      expect(order(d.saveTransitions)).toBeLessThan(order(d.buildPage));
    });
    it("cuts measured now are kept at once, unranked, then with the model's answer", async () => {
      const d = moving();
      await runReelFinish(payload, d);
      expect(d.cuts).toHaveBeenCalledWith(expect.stringMatching(/clip\.mp4$/));
      expect(saved(d)).toEqual([{ cuts: CUTS, shots: 3, ranked: null, order: [] }, KEPT]);
    });
    // D740: the clip's cuts are taken as they are. The cut at 2.5 s is mid-sentence, so it stays plain.
    const THREE = [0.7, 1.9, 2.5];
    const THREE_RANKED = { ranked: [["flash"], ["dip"], ["zoom"]] as TransitionKind[][], order: [0, 1, 2] };
    it("cuts that differ from the script's shot count: the model is asked and the clip gets transitions", async () => {
      const five = shotsOf([...LINES, "Shop now.", "Link below."]);
      const d = moving({ getShots: vi.fn(async () => five), cuts: vi.fn(async () => THREE), rankTransitions: vi.fn(async () => THREE_RANKED) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.rankTransitions).toHaveBeenCalledTimes(1);
      expect(d.rankTransitions).toHaveBeenCalledWith(expect.objectContaining({ shots: five, cuts: THREE }));
      expect(saved(d).at(-1)).toEqual({ cuts: THREE, shots: 5, ...THREE_RANKED });
      expect(stepOf(d, "transitions")).toBe(transitionsResult(2, 3, "ok"));
      expect(completed(d)[3].notes).toContainEqual({ key: "transitions", text: transitionsNote(["flash", "dip", null], "ok") });
      expect(built(d).transitions).toEqual({ cuts: THREE, perCut: ["flash", "dip", null] });
    });
    it("a finish kept before, left plain for a mismatch, is asked at its next finish", async () => {
      const d = moving({ rankTransitions: vi.fn(async () => THREE_RANKED) }, { transitions: { cuts: THREE, shots: 6, ranked: null, order: [] } });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.cuts).not.toHaveBeenCalled();
      expect(d.rankTransitions).toHaveBeenCalledTimes(1);
      expect(d.rankTransitions).toHaveBeenCalledWith(expect.objectContaining({ cuts: THREE }));
      expect(built(d).transitions).toEqual({ cuts: THREE, perCut: ["flash", "dip", null] });
    });
    it("a clip kept without its shots still gets transitions", async () => {
      const every = [...DEFAULT_TRANSITIONS];
      const d = moving({ getShots: vi.fn(async () => []), cuts: vi.fn(async () => THREE), rankTransitions: vi.fn(async () => ({ ranked: [every, every, every], order: [0, 1, 2] })) });
      expect(await runReelFinish(payload, d)).toBe("done");
      const perCut = (built(d).transitions as { perCut: Array<string | null> }).perCut;
      expect(perCut.filter(Boolean).length).toBe(2);
      expect(perCut[0]).not.toBe(perCut[1]);
    });
    it("cuts that cannot be measured never fail the finish: every cut plain, nothing kept, and the log says so", async () => {
      const d = moving({ cuts: vi.fn(async () => { throw new Error("ffmpeg timed out"); }) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(stepOf(d, "transitions")).toBe(transitionsResult(0, 0, "not-ranked"));
      expect(d.saveTransitions).not.toHaveBeenCalled();
      expect(d.rankTransitions).not.toHaveBeenCalled();
      expect(d.log).toHaveBeenCalledWith(expect.stringContaining("cuts"), expect.objectContaining({ error: "ffmpeg timed out" }));
    });
    it("a request that fails never fails the finish: every cut plain, and the kept value is still not ranked, so the next finish asks", async () => {
      const d = moving({ rankTransitions: vi.fn(async () => { throw new Error("no answer in 30000 ms"); }) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(stepOf(d, "transitions")).toBe(transitionsResult(0, 2, "not-ranked"));
      expect(saved(d).every((t) => t.ranked === null)).toBe(true);
      expect(d.log).toHaveBeenCalledWith(expect.stringContaining("transitions"), expect.objectContaining({ error: "no answer in 30000 ms" }));
    });
    it("a save that fails never fails the finish: the transitions are still applied", async () => {
      const d = moving({ saveTransitions: vi.fn(async () => { throw new Error("database down"); }) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.saveTransitions).toHaveBeenCalledTimes(2);
      expect(built(d).transitions).toEqual({ cuts: CUTS, perCut: [null, "leak"] });
      expect(d.log).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ error: "database down" }));
    });
    it("measures the cuts before the page is built: building the page moves the clip's file", async () => {
      const d = moving();
      await runReelFinish(payload, d);
      expect(order(d.cuts)).toBeLessThan(order(d.buildPage));
    });
    it("the words the rule reads are the words the preview draws: spelt and left out as the script has them", async () => {
      // "um" is heard at 0.8 s but is not in the script, so it is left out, as the preview leaves it out.
      // With it, the cut at 1.1 s would be mid-sentence; without it, a sentence has just ended there.
      const heard = said("Meet DermDoc. um Your skin friend. Try it today.");
      const first = { ranked: RANKING.ranked, order: [0, 1] };
      const d = moving({ cuts: vi.fn(async () => [1.1, 2.3]), rankTransitions: vi.fn(async () => first) }, { words: heard });
      await runReelFinish(payload, d);
      const drawn = built(d).words as Array<{ text: string; start: number }>;
      expect(drawn.map((w) => w.text)).not.toContain("um");
      const kept = { cuts: [1.1, 2.3], shots: 3, ...first };
      expect(built(d).transitions).toEqual({ cuts: [1.1, 2.3], perCut: pickTransitions({ kept, allowed: DEFAULT_TRANSITIONS, words: drawn }).perCut });
      expect(built(d).transitions).toEqual({ cuts: [1.1, 2.3], perCut: ["flash", null] });
      expect(pickTransitions({ kept, allowed: DEFAULT_TRANSITIONS, words: heard }).perCut).toEqual([null, "leak"]);
    });
  });

  describe("the end card (D742)", () => {
    /** Captions and transitions off: the end card is all there is to lay. */
    const ALONE: FinishSettings = { captionStyle: "none", transitions: NO_TILES, endCard: "over", useName: false };
    const ending = (settings: Partial<FinishSettings> = {}, over: Partial<FinishDeps> = {}) => deps({ getSettings: vi.fn(async () => ({ ...ALONE, ...settings })), ...over });
    const calls = (fn: unknown) => (fn as ReturnType<typeof vi.fn>).mock.calls;
    const built = (d: FinishDeps) => calls(d.buildPage)[0][1] as { words: unknown[]; transitions: unknown; end: { kind: string; words: EndWords; mark: string; brandName: string; logo: string | null; last: string | null } | null };
    const completed = (d: FinishDeps) => {
      const [, , output, found, madeWith] = calls(d.complete)[0] as [string, string, string | null, { notes: Array<{ key: string; text: string }> }, FinishSettings & { end: unknown }];
      return { output, notes: found.notes, madeWith };
    };
    const lastSteps = (d: FinishDeps) => calls(d.setSteps).at(-1)?.[2] as Array<{ key: string; result: string | null }>;
    const fails = (message: string) => vi.fn(async () => { throw new Error(message); });
    const none = { ...INFO, words: null };
    const noLogo = { ...INFO, logoUrl: null };

    it("look None: nothing is read or asked, and it says it is off", async () => {
      const d = ending({ captionStyle: "highlight", endCard: "none" });
      expect(await runReelFinish(payload, d)).toBe("done");
      for (const fn of [d.getEndInfo, d.writeEndWords, d.saveEndWords, d.fetchLogo, d.lastFrame]) expect(fn).not.toHaveBeenCalled();
      expect(built(d).end).toBeNull();
      expect(lastSteps(d).map((s) => s.key)).not.toContain("end");
      expect(completed(d).madeWith.end).toEqual({ state: "off" });
    });
    it("only an end card: the clip is not listened to, the kept words are drawn, and the file is kept", async () => {
      const d = ending();
      expect(await runReelFinish(payload, d)).toBe("done");
      for (const fn of [d.listen, d.saveWords, d.writeEndWords, d.saveEndWords, d.cuts, d.look, d.lastFrame]) expect(fn).not.toHaveBeenCalled();
      expect(d.fetchLogo).toHaveBeenCalledWith("https://files/logo.png", "/tmp/finish");
      expect(built(d)).toMatchObject({ words: [], transitions: null });
      expect(built(d).end).toEqual({ kind: "over", words: KEPT_WORDS, mark: "logo", brandName: "DermDoc", logo: "logo.png", last: null });
      expect(completed(d)).toEqual({ output: "https://files/finished.mp4", notes: [], madeWith: { ...ALONE, end: { state: "made", words: KEPT_WORDS, mark: "logo" } } });
      expect(calls(d.setSteps).map((c) => c[2])).toEqual([
        [{ key: "end", result: null }],
        [{ key: "end", result: END_STEP_READY }, { key: "render", result: null }],
        [{ key: "end", result: END_STEP_READY }, { key: "render", result: "Done" }],
      ]);
    });
    it("its line comes after the transitions and before the render", async () => {
      const d = ending({ captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS });
      await runReelFinish(payload, d);
      expect(lastSteps(d).map((s) => s.key)).toEqual(["listen", "check", "stress", "place", "transitions", "end", "render"]);
    });
    it("no voice heard: the end card is still laid, and a line says there are no captions", async () => {
      const d = ending({ captionStyle: "highlight" }, { listen: vi.fn(async () => []) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(built(d)).toMatchObject({ words: [], end: { kind: "over" } });
      expect(completed(d).output).toBe("https://files/finished.mp4");
      expect(completed(d).notes).toEqual([{ key: "no-voice", text: FINISH_NO_VOICE }]);
    });
    it("no words kept: the model is asked once, and its words are kept with where to buy, looked up by code", async () => {
      const shots = shotsOf(["Meet DermDoc."]);
      const d = ending({}, { getEndInfo: vi.fn(async () => none), getShots: vi.fn(async () => shots) });
      expect(await runReelFinish(payload, d)).toBe("done");
      const wrote = { line: "Wake up softer", button: "Shop now", where: "Purplle" };
      expect(d.writeEndWords).toHaveBeenCalledTimes(1);
      expect(d.writeEndWords).toHaveBeenCalledWith({ shots, product: "Calm Night Cream", where: "Purplle", recordFor: { orgId: "o1", clientId: "c1" } });
      expect(calls(d.saveEndWords)).toEqual([["r1", wrote]]);
      expect(built(d).end?.words).toEqual(wrote);
      // The next finish has them kept, and does not ask.
      const again = ending({}, { getEndInfo: vi.fn(async () => ({ ...INFO, words: wrote })) });
      await runReelFinish(payload, again);
      expect(again.writeEndWords).not.toHaveBeenCalled();
      expect(built(again).end?.words).toEqual(wrote);
    });
    it("a line or a button alone is kept words; with both empty the model is asked", async () => {
      const line = ending({}, { getEndInfo: vi.fn(async () => ({ ...INFO, words: { line: "Glow", button: "", where: "" } })) });
      await runReelFinish(payload, line);
      expect(line.writeEndWords).not.toHaveBeenCalled();
      const empty = ending({}, { getEndInfo: vi.fn(async () => ({ ...INFO, words: { line: "", button: "", where: "Nykaa" } })) });
      await runReelFinish(payload, empty);
      expect(empty.writeEndWords).toHaveBeenCalledTimes(1);
    });
    it("words that cannot be written never fail the finish: no end card, the reel says so, nothing is kept", async () => {
      const d = ending({ captionStyle: "highlight" }, { getEndInfo: vi.fn(async () => none), writeEndWords: fails("no answer in 30000 ms") });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(built(d).end).toBeNull();
      expect(d.saveEndWords).not.toHaveBeenCalled();
      expect(completed(d).notes).toContainEqual({ key: "end-card", text: END_NO_WORDS });
      expect(completed(d).madeWith.end).toEqual({ state: "no-words" });
      expect(lastSteps(d)).toContainEqual({ key: "end", result: END_STEP_NO_WORDS });
      expect(d.log).toHaveBeenCalledWith(expect.stringContaining("end card"), expect.objectContaining({ error: "no answer in 30000 ms" }));
    });
    it("words that cannot be written and no logo: the wait wins, nothing is said about the words, and the next finish asks again", async () => {
      const d = ending({ captionStyle: "highlight" }, { getEndInfo: vi.fn(async () => ({ ...none, logoUrl: null })), writeEndWords: fails("503") });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.writeEndWords).toHaveBeenCalledTimes(1);
      expect(d.saveEndWords).not.toHaveBeenCalled();
      expect(built(d).end).toBeNull();
      expect(completed(d).madeWith.end).toEqual({ state: "waiting" });
      expect(completed(d).notes).toEqual([{ key: "end-card", text: endWaiting("DermDoc") }]);
      expect(lastSteps(d)).toContainEqual({ key: "end", result: END_STEP_WAITING });
    });
    it("words that cannot be written after a skipped logo: no words, not a wait", async () => {
      const d = ending({ useName: true }, { getEndInfo: vi.fn(async () => ({ ...none, logoUrl: null })), writeEndWords: fails("503") });
      await runReelFinish(payload, d);
      expect(completed(d).madeWith.end).toEqual({ state: "no-words" });
    });
    it("what the end card needs cannot be read: the reel is finished without one", async () => {
      const d = ending({ captionStyle: "highlight" }, { getEndInfo: fails("database down") });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(built(d).end).toBeNull();
      expect(d.writeEndWords).not.toHaveBeenCalled();
      // Nothing is said of the words: they may well be there.
      expect(completed(d).madeWith.end).toEqual({ state: "failed" });
      expect(completed(d).notes).toEqual([{ key: "end-card", text: END_NOT_MADE }]);
      expect(lastSteps(d)).toContainEqual({ key: "end", result: END_STEP_NOT_MADE });
    });
    it("where to buy as a person typed it is kept when the line and the button are written", async () => {
      const d = ending({}, { getEndInfo: vi.fn(async () => ({ ...INFO, words: { line: "", button: "", where: "Nykaa" } })) });
      await runReelFinish(payload, d);
      expect(calls(d.saveEndWords)[0][1]).toMatchObject({ where: "Nykaa" });
      expect(built(d).end?.words.where).toBe("Nykaa");
    });
    it("no logo: the words are still written and kept, captions and transitions are still made, and the reel says it waits", async () => {
      const cuts = [0.7, 1.9];
      const d = ending({ captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS }, {
        getEndInfo: vi.fn(async () => ({ ...none, logoUrl: null })), listen: vi.fn(async () => said("Meet DermDoc. Your skin friend. Try it today.")),
        getShots: vi.fn(async () => shotsOf(["Meet DermDoc.", "Your skin friend.", "Try it today."])), cuts: vi.fn(async () => cuts),
        rankTransitions: vi.fn(async () => ({ ranked: [["flash"], ["leak"]] as TransitionKind[][], order: [1, 0] })),
      });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.saveEndWords).toHaveBeenCalledTimes(1);
      expect(d.fetchLogo).not.toHaveBeenCalled();
      expect(built(d).end).toBeNull();
      expect(built(d).words).toHaveLength(8);
      expect(built(d).transitions).toEqual({ cuts, perCut: [null, "leak"] });
      expect(completed(d).madeWith.end).toEqual({ state: "waiting" });
      expect(completed(d).notes).toContainEqual({ key: "end-card", text: endWaiting("DermDoc") });
      expect(lastSteps(d)).toContainEqual({ key: "end", result: END_STEP_WAITING });
    });
    it("only an end card, and it waits: no file is made, and the reel still says what it waits for", async () => {
      const d = ending({}, { getEndInfo: vi.fn(async () => noLogo) });
      expect(await runReelFinish(payload, d)).toBe("done");
      for (const fn of [d.buildPage, d.render, d.upload]) expect(fn).not.toHaveBeenCalled();
      expect(completed(d)).toEqual({ output: null, notes: [{ key: "end-card", text: endWaiting("DermDoc") }], madeWith: { ...ALONE, end: { state: "waiting" } } });
      expect(lastSteps(d)).toEqual([{ key: "end", result: END_STEP_WAITING }]);
    });
    it("the logo was skipped: the brand's name is drawn, and no logo is fetched", async () => {
      const d = ending({ useName: true }, { getEndInfo: vi.fn(async () => noLogo) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.fetchLogo).not.toHaveBeenCalled();
      expect(built(d).end).toMatchObject({ mark: "name", brandName: "DermDoc", logo: null });
      expect(completed(d).madeWith.end).toEqual({ state: "made", words: KEPT_WORDS, mark: "name" });
    });
    it("the logo was skipped and the brand has one now: the logo is drawn", async () => {
      const d = ending({ useName: true });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.fetchLogo).toHaveBeenCalledTimes(1);
      expect(built(d).end).toMatchObject({ mark: "logo" });
      expect(completed(d).madeWith.end).toEqual({ state: "made", words: KEPT_WORDS, mark: "logo" });
    });
    it("a logo that cannot be used never fails the finish: the brand's name is drawn, and the reel says so", async () => {
      const d = ending({}, { fetchLogo: fails("404") });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(built(d).end).toMatchObject({ mark: "name", logo: null });
      expect(completed(d).madeWith.end).toEqual({ state: "made", words: KEPT_WORDS, mark: "name", unusable: true });
      expect(completed(d).notes).toEqual([{ key: "end-card", text: END_LOGO_UNUSABLE }]);
    });
    it.each(["card", "full"] as const)("%s gets the clip's last frame, taken before the page is built: building the page moves the clip's file", async (endCard) => {
      const measure = vi.fn().mockResolvedValueOnce(good).mockResolvedValueOnce({ ...good, seconds: 22.64 });
      const d = ending({ endCard }, { measure });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.lastFrame).toHaveBeenCalledWith(expect.stringMatching(/clip\.mp4$/), "/tmp/finish");
      expect(order(d.lastFrame)).toBeLessThan(order(d.buildPage));
      expect(built(d).end).toMatchObject({ kind: endCard, last: "last.jpg" });
    });
    it.each(["card", "full"] as const)("%s: a last frame that cannot be taken never fails the finish", async (endCard) => {
      const measure = vi.fn().mockResolvedValueOnce(good).mockResolvedValueOnce({ ...good, seconds: 22.64 });
      const d = ending({ endCard }, { measure, lastFrame: fails("ffmpeg took over 20000 ms") });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(built(d).end).toMatchObject({ kind: endCard, mark: "logo", last: null });
      expect(completed(d).madeWith.end).toMatchObject({ state: "made", mark: "logo" });
      // A darker ground is nothing a person can act on: only the worker's log says it.
      expect(completed(d).notes).toEqual([]);
      expect(d.log).toHaveBeenCalledWith(expect.stringContaining("last frame"), expect.objectContaining({ error: "ffmpeg took over 20000 ms" }));
    });
    it("Card and Full page make the file 2.6 seconds longer: one the clip's own length is not kept as one with an end card", async () => {
      const clip = { ...good, seconds: 20 };
      for (const endCard of ["card", "full"] as const) {
        const right = ending({ endCard }, { measure: vi.fn().mockResolvedValueOnce(clip).mockResolvedValueOnce({ ...clip, seconds: 22.6 }) });
        expect(await runReelFinish(payload, right)).toBe("done");
        const short = ending({ captionStyle: "highlight", endCard }, { measure: vi.fn(async () => clip) });
        expect(await runReelFinish(payload, short)).toBe("done");
        expect(short.render).toHaveBeenCalledTimes(2);
        expect(completed(short).madeWith.end).toEqual({ state: "failed" });
        expect(short.log).toHaveBeenCalledWith(expect.stringContaining("without"), expect.objectContaining({ error: expect.stringContaining("20.00 s long") }));
      }
    });
    it("a caption line up with the pill stays off it, and the line about placing counts it", async () => {
      // One line in the last three seconds, with faces everywhere but the top of the frame: with no pill it moves up there.
      const late = [{ text: "tonight", start: 18, end: 18.6 }];
      const look: ClipLook = { cuts: [], frames: [{ t: 18, found: [400, 800, 1200].map((y) => ({ kind: "face" as const, x: 0, y, w: 1080, h: 400 })) }] };
      const d = ending({ captionStyle: "highlight" }, { listen: vi.fn(async () => late), look: vi.fn(async () => look) });
      await runReelFinish(payload, d);
      const lines = buildLines(late, good.seconds, STYLE_RULES.highlight);
      const args = { lines, rects: lines.map((l) => lineRect(l, late, STYLE_RULES.highlight, [])), look, clipSeconds: good.seconds };
      const own = [{ from: good.seconds - 3, to: good.seconds, ...PILL }];
      const [free, held] = [placeLines(args), placeLines({ ...args, own })];
      expect(held).not.toEqual(free);
      expect(lastSteps(d)).toContainEqual({ key: "place", result: placeResult(held.moved, held.shots, held.off) });
      expect(placeResult(held.moved, held.shots, held.off)).not.toBe(placeResult(free.moved, free.shots, free.off));
      // No pill is drawn while the reel waits for a logo, so nothing is kept clear for it.
      const waits = ending({ captionStyle: "highlight" }, { listen: vi.fn(async () => late), look: vi.fn(async () => look), getEndInfo: vi.fn(async () => noLogo) });
      await runReelFinish(payload, waits);
      expect(lastSteps(waits)).toContainEqual({ key: "place", result: placeResult(free.moved, free.shots, free.off) });
    });
    describe("a render that fails with the end card (a finish never fails because of it)", () => {
      const CAPTIONED = { captionStyle: "highlight" as const, transitions: DEFAULT_TRANSITIONS };
      const boom = { ok: false, seconds: 3, tail: "boom" };
      const fine = { ok: true, seconds: 40, tail: "" };
      const moving = {
        listen: vi.fn(async () => said("Meet DermDoc. Your skin friend. Try it today.")), cuts: vi.fn(async () => [0.7, 1.9]),
        rankTransitions: vi.fn(async () => ({ ranked: [["flash"], ["leak"]] as TransitionKind[][], order: [1, 0] })),
      };
      it("is made once more without it: same captions and transitions, and the reel says so", async () => {
        const d = ending(CAPTIONED, { ...moving, render: vi.fn(async () => fine).mockResolvedValueOnce(boom) });
        expect(await runReelFinish(payload, d)).toBe("done");
        const pages = calls(d.buildPage).map((c) => c[1]);
        expect(pages).toHaveLength(2);
        expect(pages[0].end).toMatchObject({ kind: "over" });
        expect(pages[0].transitions).not.toBeNull();
        expect(pages[1]).toEqual({ ...pages[0], end: null });
        expect(completed(d)).toMatchObject({ output: "https://files/finished.mp4", madeWith: { end: { state: "failed" } } });
        expect(completed(d).notes.filter((n) => n.key === "end-card")).toEqual([{ key: "end-card", text: END_NOT_MADE }]);
        expect(completed(d).notes.some((n) => n.key === "transitions")).toBe(true);
        expect(lastSteps(d)).toContainEqual({ key: "end", result: END_STEP_NOT_MADE });
        // Only what passed the checks is kept.
        expect(calls(d.upload)).toEqual([[calls(d.render)[1][0].out]]);
        expect(d.log).toHaveBeenCalledWith(expect.stringContaining("without"), expect.objectContaining({ error: expect.stringContaining("boom") }));
      });
      it("also when the render throws, or its file cannot be measured", async () => {
        const threw = ending(CAPTIONED, { ...moving, render: vi.fn(async () => fine).mockRejectedValueOnce(new Error("no browser")) });
        expect(await runReelFinish(payload, threw)).toBe("done");
        expect(completed(threw).madeWith.end).toEqual({ state: "failed" });
        const unread = ending(CAPTIONED, { ...moving, measure: vi.fn(async () => good).mockResolvedValueOnce(good).mockRejectedValueOnce(new Error("ffprobe")) });
        expect(await runReelFinish(payload, unread)).toBe("done");
        expect(completed(unread).madeWith.end).toEqual({ state: "failed" });
      });
      it("only the one line about the end card is left, whatever it said before", async () => {
        const d = ending(CAPTIONED, { ...moving, fetchLogo: fails("404"), render: vi.fn(async () => fine).mockResolvedValueOnce(boom) });
        await runReelFinish(payload, d);
        expect(completed(d).notes.filter((n) => n.key === "end-card")).toEqual([{ key: "end-card", text: END_NOT_MADE }]);
      });
      it("the line about placing is counted again without the pill", async () => {
        const late = [{ text: "tonight", start: 18, end: 18.6 }];
        // Faces everywhere but the top, where the pill is: with it there is no clear place, without it there is.
        const look: ClipLook = { cuts: [], frames: [{ t: 18, found: [400, 800, 1200].map((y) => ({ kind: "face" as const, x: 0, y, w: 1080, h: 400 })) }] };
        const d = ending({ captionStyle: "highlight" }, { listen: vi.fn(async () => late), look: vi.fn(async () => look), render: vi.fn(async () => fine).mockResolvedValueOnce(boom) });
        await runReelFinish(payload, d);
        const first = calls(d.setSteps).map((c) => c[2]).find((steps) => steps.some((s: { key: string }) => s.key === "end"));
        expect(first).toContainEqual({ key: "place", result: placeResult(0, 1, 1) });
        expect(lastSteps(d)).toContainEqual({ key: "place", result: placeResult(1, 1, 0) });
        expect(completed(d).notes.map((n) => n.key)).not.toContain("no-place");
      });
      it("fails as before when it fails without the end card too", async () => {
        const d = ending(CAPTIONED, { ...moving, render: vi.fn(async () => boom) });
        await expect(runReelFinish(payload, d)).rejects.toThrow(/boom/);
        expect(d.render).toHaveBeenCalledTimes(2);
        for (const fn of [d.upload, d.complete]) expect(fn).not.toHaveBeenCalled();
        expect(d.cleanUp).toHaveBeenCalledTimes(1);
      });
      it("with nothing but the end card to lay, the clip stays as it was made", async () => {
        const d = ending({}, { render: vi.fn(async () => boom) });
        expect(await runReelFinish(payload, d)).toBe("done");
        expect(d.render).toHaveBeenCalledTimes(1);
        expect(completed(d)).toEqual({ output: null, notes: [{ key: "end-card", text: END_NOT_MADE }], madeWith: { ...ALONE, end: { state: "failed" } } });
      });
      it("where nothing can be rendered at all, that is the failure: it says nothing of the end card", async () => {
        const d = ending({}, { render: vi.fn(async () => { throw new FinishNotHere(); }) });
        await expect(runReelFinish(payload, d)).rejects.toBeInstanceOf(FinishNotHere);
        expect(d.render).toHaveBeenCalledTimes(1);
        expect(d.complete).not.toHaveBeenCalled();
      });
      it("with no end card there is no second render", async () => {
        const d = ending({ ...CAPTIONED, endCard: "none" }, { ...moving, render: vi.fn(async () => boom) });
        await expect(runReelFinish(payload, d)).rejects.toThrow(/boom/);
        expect(d.render).toHaveBeenCalledTimes(1);
      });
    });
    it("a person typed words while the model wrote: theirs are read again and drawn", async () => {
      const getEndInfo = vi.fn(async () => INFO).mockResolvedValueOnce(none as typeof INFO);
      const d = ending({}, { getEndInfo, saveEndWords: vi.fn(async () => false) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(getEndInfo).toHaveBeenCalledTimes(2);
      expect(built(d).end?.words).toEqual(KEPT_WORDS);
    });
    it("words that could not be kept are still drawn in this finish", async () => {
      const wrote = { line: "Wake up softer", button: "Shop now", where: "Purplle" };
      for (const saveEndWords of [vi.fn(async () => false), fails("database down")]) {
        const d = ending({}, { getEndInfo: vi.fn(async () => none), saveEndWords });
        expect(await runReelFinish(payload, d)).toBe("done");
        expect(built(d).end?.words).toEqual(wrote);
        expect(completed(d).madeWith.end).toEqual({ state: "made", words: wrote, mark: "logo" });
        expect(completed(d).notes).toEqual([{ key: "end-card", text: END_WORDS_NOT_KEPT }]);
        expect(lastSteps(d)).toContainEqual({ key: "end", result: END_STEP_READY });
      }
    });
    it("a save that fails is tried three times in place, and the model is never asked again for it", async () => {
      const down = ending({}, { getEndInfo: vi.fn(async () => none), saveEndWords: fails("database down") });
      await runReelFinish(payload, down);
      expect(down.saveEndWords).toHaveBeenCalledTimes(3);
      expect(down.writeEndWords).toHaveBeenCalledTimes(1);
      const blip = ending({}, { getEndInfo: vi.fn(async () => none), saveEndWords: vi.fn(async () => true).mockRejectedValueOnce(new Error("blip")) });
      expect(await runReelFinish(payload, blip)).toBe("done");
      expect(blip.saveEndWords).toHaveBeenCalledTimes(2);
      expect(completed(blip).notes).toEqual([]);
    });
    it("words not kept and a logo that cannot be used: one line says both", async () => {
      const d = ending({}, { getEndInfo: vi.fn(async () => none), saveEndWords: fails("database down"), fetchLogo: fails("404") });
      await runReelFinish(payload, d);
      expect(completed(d).notes).toEqual([{ key: "end-card", text: `${END_WORDS_NOT_KEPT} ${END_LOGO_UNUSABLE}` }]);
    });
    it("words not kept while the reel waits for a logo: only the wait is said", async () => {
      const d = ending({}, { getEndInfo: vi.fn(async () => ({ ...none, logoUrl: null })), saveEndWords: fails("database down") });
      await runReelFinish(payload, d);
      expect(completed(d).notes).toEqual([{ key: "end-card", text: endWaiting("DermDoc") }]);
    });
  });
});
