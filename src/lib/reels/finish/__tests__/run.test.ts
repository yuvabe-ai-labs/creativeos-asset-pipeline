import { describe, expect, it, vi } from "vitest";
import type { ReelFinishRow } from "@/lib/db/types";
import { buildLines } from "../../../../../public/reel-finish/captions.mjs";
import { lineRect, placeLines } from "../../../../../public/reel-finish/place.mjs";
import { STYLE_RULES } from "../../../../../public/reel-finish/styles.mjs";
import { DEFAULT_TRANSITIONS, PLACE_NOT_LOOKED, noteNoPlace, placeResult } from "../../constants";
import type { ClipLook } from "../../schema";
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
    getScript: vi.fn(async () => []),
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
    ...over,
  };
}
const PLAIN = { notes: [], faults: [] };
const HIGHLIGHT = { captionStyle: "highlight" as const, transitions: DEFAULT_TRANSITIONS };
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
    const withWords = (text: string, over: Partial<ReelFinishRow> = {}) => deps({ getFinish: vi.fn(async () => row({ words: said(text), ...over })), getScript: vi.fn(async () => SCRIPT) });

    it("captions take the script's spelling, from the script the clip was made from", async () => {
      const d = deps({ listen: vi.fn(async () => said("try dermdoc today")), getScript: vi.fn(async () => SCRIPT) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.getScript).toHaveBeenCalledWith("v1");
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
      const d = deps({ listen: vi.fn(async () => late), getScript: vi.fn(async () => SCRIPT) });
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
      deps({ getFinish: vi.fn(async () => row({ words: TEN, ...rowOver })), getScript: vi.fn(async () => SCRIPT), getSettings: vi.fn(async () => ({ captionStyle, transitions: DEFAULT_TRANSITIONS })), ...over });
    const built = (d: FinishDeps) => (d.buildPage as ReturnType<typeof vi.fn>).mock.calls[0][1] as { style: string; stressed: number[] };

    it("reads the reel's own style, and the page is built in it", async () => {
      const d = styled("slam");
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.getSettings).toHaveBeenCalledWith("r1");
      expect(built(d).style).toBe("slam");
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4", PLAIN, { captionStyle: "slam", transitions: DEFAULT_TRANSITIONS });
    });
    it("None is done at once: no listening, no model, no file, and it says what it was made with", async () => {
      const d = deps({ getSettings: vi.fn(async () => ({ captionStyle: "none" as const, transitions: DEFAULT_TRANSITIONS })) });
      expect(await runReelFinish(payload, d)).toBe("done");
      for (const fn of [d.listen, d.saveWords, d.rank, d.download, d.render, d.upload, d.setSteps]) expect(fn).not.toHaveBeenCalled();
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", null, PLAIN, { captionStyle: "none", transitions: DEFAULT_TRANSITIONS });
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
      const d = deps({ getFinish: vi.fn(async () => row({ words: long })), getSettings: vi.fn(async () => ({ captionStyle: "slam" as const, transitions: DEFAULT_TRANSITIONS })) });
      expect(await runReelFinish(payload, d)).toBe("done");
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4",
        { notes: [{ key: "too-wide", text: '"Dermatologicallytested" is too long for the frame, so it is drawn at the smallest caption size.' }], faults: [] }, { captionStyle: "slam", transitions: DEFAULT_TRANSITIONS });
    });
    it("a clip with no voice says what it was made with", async () => {
      const d = deps({ listen: vi.fn(async () => []), getSettings: vi.fn(async () => ({ captionStyle: "karaoke" as const, transitions: DEFAULT_TRANSITIONS })) });
      expect(await runReelFinish(payload, d)).toBe("no-voice");
      expect(d.rank).not.toHaveBeenCalled();
      expect(d.complete).toHaveBeenCalledWith("v1", "t1", null, PLAIN, { captionStyle: "karaoke", transitions: DEFAULT_TRANSITIONS });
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
      const d = placing({ look: vi.fn(async () => FACE_LOOK), getSettings: vi.fn(async () => ({ captionStyle: "karaoke" as const, transitions: DEFAULT_TRANSITIONS })) });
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
      const allOut = deps({ getFinish: vi.fn(async () => row({ words: said("um honestly") })), getScript: vi.fn(async () => ["Try DermDoc today"]) });
      for (const d of [off, silent, allOut]) {
        await runReelFinish(payload, d);
        expect(d.look).not.toHaveBeenCalled();
        expect(d.saveLook).not.toHaveBeenCalled();
      }
    });
  });
});
