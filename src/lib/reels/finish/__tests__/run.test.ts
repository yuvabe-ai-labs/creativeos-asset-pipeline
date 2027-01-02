import { describe, expect, it, vi } from "vitest";
import type { ReelFinishRow } from "@/lib/db/types";
import { buildLines } from "../../../../../public/reel-finish/captions.mjs";
import { lineRect, placeLines } from "../../../../../public/reel-finish/place.mjs";
import { STYLE_RULES } from "../../../../../public/reel-finish/styles.mjs";
import { pickTransitions } from "../../../../../public/reel-finish/transitions.mjs";
import { DEFAULT_TRANSITIONS, FINISH_NO_VOICE, PLACE_NOT_LOOKED, noteNoPlace, placeResult, transitionsNote, transitionsResult } from "../../constants";
import type { ClipLook, ClipTransitions, ShotText, TransitionKind } from "../../schema";
import { FinalFinishFailure } from "../errors";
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
    ...over,
  };
}
const PLAIN = { notes: [], faults: [] };
/** Every transition tile off: the tests of parts 1 to 4 finish with captions alone, as they did. */
const NO_TILES: TransitionKind[] = [];
/** The script's shots, with only their spoken lines filled in. */
const shotsOf = (lines: string[]): ShotText[] => lines.map((line) => ({ line } as ShotText));
const HIGHLIGHT = { captionStyle: "highlight" as const, transitions: NO_TILES };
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
    expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4", PLAIN, HIGHLIGHT);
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
    expect(d.complete).toHaveBeenCalledWith("v1", "t1", null, PLAIN, HIGHLIGHT);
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
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4", { notes: [LEFT_OUT], faults: [] }, HIGHLIGHT);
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
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", null, { notes: [{ key: "taken-out", text: '"um" and "honestly" were left out of the captions, because they are not in the script.' }], faults: [] }, HIGHLIGHT);
    });
    it("a caption too brief to read is only noted", async () => {
      const blink = [{ text: "Wow.", start: 1, end: 1.1 }, { text: "soft", start: 1.2, end: 1.5 }, { text: "skin", start: 3, end: 3.6 }];
      const d = deps({ listen: vi.fn(async () => blink) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4",
        { notes: [{ key: "too-brief", text: "One caption is on screen too briefly to read." }], faults: [] }, HIGHLIGHT);
    });
    it("a word timed after the clip's end is never drawn", async () => {
      const late = [...said("try dermdoc today"), { text: "bye", start: 25, end: 25.3 }];
      const d = deps({ listen: vi.fn(async () => late), getShots: vi.fn(async () => shotsOf(SCRIPT)) });
      await runReelFinish(payload, d);
      expect(d.buildPage).toHaveBeenCalledWith("/tmp/finish", expect.objectContaining({ words: said("Try DermDoc today") }));
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4", PLAIN, HIGHLIGHT);
    });
    it("a clip kept with no script (an older clip) is finished as before: nothing is respelt, nothing is found", async () => {
      const d = deps({ listen: vi.fn(async () => said("anything um at all")) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.buildPage).toHaveBeenCalledWith("/tmp/finish", expect.objectContaining({ words: said("anything um at all") }));
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4", PLAIN, HIGHLIGHT);
    });
  });

  describe("the reel's caption style (D734)", () => {
    const SCRIPT = ["My night routine always ends with this kojic cream tonight"];
    const TEN = said("my night routine always ends with this kojic cream tonight");
    const styled = (captionStyle: "none" | "highlight" | "karaoke" | "slam" | "editorial", over: Partial<FinishDeps> = {}, rowOver: Partial<ReelFinishRow> = {}) =>
      deps({ getFinish: vi.fn(async () => row({ words: TEN, ...rowOver })), getShots: vi.fn(async () => shotsOf(SCRIPT)), getSettings: vi.fn(async () => ({ captionStyle, transitions: NO_TILES })), ...over });
    const built = (d: FinishDeps) => (d.buildPage as ReturnType<typeof vi.fn>).mock.calls[0][1] as { style: string; stressed: number[] };

    it("reads the reel's own style, and the page is built in it", async () => {
      const d = styled("slam");
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.getSettings).toHaveBeenCalledWith("r1");
      expect(built(d).style).toBe("slam");
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4", PLAIN, { captionStyle: "slam", transitions: NO_TILES });
    });
    it("None is done at once: no listening, no model, no file, and it says what it was made with", async () => {
      const d = deps({ getSettings: vi.fn(async () => ({ captionStyle: "none" as const, transitions: NO_TILES })) });
      expect(await runReelFinish(payload, d)).toBe("done");
      for (const fn of [d.listen, d.saveWords, d.rank, d.download, d.render, d.upload, d.setSteps]) expect(fn).not.toHaveBeenCalled();
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", null, PLAIN, { captionStyle: "none", transitions: NO_TILES });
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
      const d = deps({ getFinish: vi.fn(async () => row({ words: long })), getSettings: vi.fn(async () => ({ captionStyle: "slam" as const, transitions: NO_TILES })) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4",
        { notes: [{ key: "too-wide", text: '"Dermatologicallytested" is too long for the frame, so it is drawn at the smallest caption size.' }], faults: [] }, { captionStyle: "slam", transitions: NO_TILES });
    });
    it("a clip with no voice says what it was made with", async () => {
      const d = deps({ listen: vi.fn(async () => []), getSettings: vi.fn(async () => ({ captionStyle: "karaoke" as const, transitions: NO_TILES })) });
      expect(await runReelFinish(payload, d)).toBe("no-voice");
      expect(d.rank).not.toHaveBeenCalled();
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", null, PLAIN, { captionStyle: "karaoke", transitions: NO_TILES });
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
      const d = placing({ look: vi.fn(async () => FACE_LOOK), getSettings: vi.fn(async () => ({ captionStyle: "karaoke" as const, transitions: NO_TILES })) });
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
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4", PLAIN, HIGHLIGHT);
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
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4", { notes: [{ key: "no-place", text: noteNoPlace(1) }], faults: [] }, HIGHLIGHT);
    });
    it("the clip is never looked at when nothing will be laid over it: captions off, no voice, every word left out", async () => {
      const off = deps({ getSettings: vi.fn(async () => ({ captionStyle: "none" as const, transitions: DEFAULT_TRANSITIONS })) });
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
    const TILES = { captionStyle: "highlight" as const, transitions: DEFAULT_TRANSITIONS };
    const OFF_TILES = { captionStyle: "none" as const, transitions: DEFAULT_TRANSITIONS };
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
      expect(madeWith).toEqual(TILES);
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
      const d = moving({ getFinish: vi.fn(async () => row()), getSettings: vi.fn(async () => ({ captionStyle: "none" as const, transitions: NO_TILES })) });
      expect(await runReelFinish(payload, d)).toBe("done");
      for (const fn of [d.listen, d.download, d.measure, d.cuts, d.rankTransitions, d.buildPage, d.render]) expect(fn).not.toHaveBeenCalled();
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", null, PLAIN, { captionStyle: "none", transitions: NO_TILES });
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
});
