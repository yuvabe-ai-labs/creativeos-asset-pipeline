import { describe, expect, it } from "vitest";
import { REEL_STUCK_MS } from "../constants";
import { canEditShots, canRemoveShot, canTick, conceptsForProduct, ideaRoom, isReelBusy, isReelLive, latestClip, parseStories, reelGroup, reelStatusNow, sketchStatusNow, isReelFinishing, sameFinishSettings, endWaits, expectedEnd, finishAgainFor, finishIsCurrent } from "../rules";
import type { ClipStatus, EndWords, FinishSettings, ReelClip, ReelStatus } from "../schema";
import { details, i1, i2, i3, night, skin } from "./fixtures";

describe("reel rules", () => {
  it("offers only switched-on concepts that suit the type; an empty list suits every type", () => {
    expect(conceptsForProduct([night, { ...night, id: "b", active: false }, { ...night, id: "c", productTypes: ["sunscreen"] },
      { ...night, id: "d", productTypes: [] }], "night cream").map((c) => c.id)).toEqual(["a", "d"]);
  });
  it("matches a product type whatever its capitals", () => {
    expect(conceptsForProduct([night], "Night Cream ")).toHaveLength(1);
  });
  it("reads stories one per line, trimmed, blanks dropped, first 5 only, each cut at 300", () => {
    expect(parseStories(" a \n\n b \n" + "c\n".repeat(9))).toHaveLength(5);
    expect(parseStories(" a \n\n b ")).toEqual(["a", "b"]);
    expect(parseStories("x".repeat(400))[0]).toHaveLength(300);
  });
  it("has room for as many ideas as there are different angles, up to 5", () => {
    expect(ideaRoom(details({ who: 3, concern: 3, moment: 3 }), skin.fields)).toEqual({ count: 5, short: null });
    expect(ideaRoom(details({ who: 1, concern: 1, moment: 2 }), skin.fields).count).toBe(2);
    expect(ideaRoom(details({ who: 2, concern: 0, moment: 2 }), skin.fields)).toMatchObject({ count: 0, short: { key: "concern" } });
  });
  it("ticks up to 3", () => {
    expect(canTick([i1, i2])).toBe(true);
    expect(canTick([i1, i2, i3])).toBe(false);
  });
  it("reads a sketch drawing for more than 10 minutes as failed", () => {
    expect(sketchStatusNow("drawing", "2026-12-22T10:00:00Z", Date.parse("2026-12-22T10:10:01Z"))).toBe("failed");
    expect(sketchStatusNow("drawing", "2026-12-22T10:00:00Z", Date.parse("2026-12-22T10:09:00Z"))).toBe("drawing");
    expect(sketchStatusNow("ready", "2026-12-22T10:00:00Z", Date.parse("2026-12-22T12:00:00Z"))).toBe("ready");
  });
  it("reads a reel being written or drawn for more than 15 minutes as failed", () => {
    const at = "2026-12-22T10:00:00Z";
    expect(REEL_STUCK_MS).toBe(900_000);
    expect(reelStatusNow("drawing", at, Date.parse("2026-12-22T10:15:01Z"))).toBe("failed");
    expect(reelStatusNow("writing", at, Date.parse("2026-12-22T10:15:01Z"))).toBe("failed");
    expect(reelStatusNow("drawing", at, Date.parse("2026-12-22T10:14:00Z"))).toBe("drawing");
    expect(reelStatusNow("ready", at, Date.parse("2026-12-22T12:00:00Z"))).toBe("ready");
  });
  it("groups reels by who they wait for", () => {
    expect(["writing", "drawing", "ready", "failed"].map((s) => reelGroup({ status: s as ReelStatus, clip: null })))
      .toEqual(["working", "working", "needs_you", "needs_you"]);
  });
  it("groups a reel by its clip too", () => {
    expect(reelGroup({ status: "ready", clip: "making" })).toBe("working");
    expect(reelGroup({ status: "ready", clip: "failed" })).toBe("needs_you");
    expect(reelGroup({ status: "ready", clip: "ready" })).toBe("done");
    expect(reelGroup({ status: "failed", clip: null })).toBe("needs_you");
    expect(reelGroup({ status: "ready", clip: null })).toBe("needs_you");
  });
  it("finds a reel's latest clip", () => {
    const clip = (id: string, status: ClipStatus) => ({ id, status }) as ReelClip;
    const clips = [clip("a", "ready"), clip("b", "ready"), clip("c", "failed")];
    expect(latestClip(clips)?.id).toBe("c");
    expect(latestClip([])).toBeNull();
  });
  it("counts a reel as busy while its board is live or a clip is being made", () => {
    expect(isReelBusy({ status: "ready", clips: [{ status: "making" }] })).toBe(true);
    expect(isReelBusy({ status: "drawing", clips: [] })).toBe(true);
    expect(isReelBusy({ status: "ready", clips: [{ status: "ready" }, { status: "failed" }] })).toBe(false);
  });
  it("counts a reel as live only while it is written or drawn", () => {
    expect((["writing", "drawing", "ready", "failed"] as ReelStatus[]).map((status) => isReelLive({ status }))).toEqual([true, true, false, false]);
  });
  it("lets shots be changed only on a ready board with no clip being made", () => {
    expect(canEditShots({ status: "ready", clips: [] })).toBe(true);
    expect(canEditShots({ status: "ready", clips: [{ status: "ready" }] })).toBe(true);
    for (const status of ["writing", "drawing", "failed"] as const) expect(canEditShots({ status, clips: [] })).toBe(false);
    expect(canEditShots({ status: "ready", clips: [{ status: "ready" }, { status: "making" }] })).toBe(false);
  });
  it("lets a shot be removed on a ready board and on one that needs a fix, never while it is drawn or a clip is made", () => {
    expect(canRemoveShot({ status: "ready", clips: [] })).toBe(true);
    expect(canRemoveShot({ status: "failed", clips: [] })).toBe(true);
    for (const status of ["writing", "drawing"] as const) expect(canRemoveShot({ status, clips: [] })).toBe(false);
    expect(canRemoveShot({ status: "failed", clips: [{ status: "making" }] })).toBe(false);
  });
});

describe("the same finish settings (D739)", () => {
  const s = (captionStyle: "slam" | "none", transitions: ("flash" | "dip" | "zoom")[], over: Partial<FinishSettings> = {}): FinishSettings => ({ captionStyle, transitions, endCard: "over", useName: false, ...over });
  it("are the same whatever order the transitions are in", () => expect(sameFinishSettings(s("slam", ["dip", "flash"]), s("slam", ["flash", "dip"]))).toBe(true));
  it("differ by caption style", () => expect(sameFinishSettings(s("slam", ["dip"]), s("none", ["dip"]))).toBe(false));
  it("differ by the end card, and by the name used for the logo", () => {
    expect(sameFinishSettings(s("slam", []), s("slam", [], { endCard: "none" }))).toBe(false);
    expect(sameFinishSettings(s("slam", []), s("slam", [], { useName: true }))).toBe(false);
  });
  it("differ by the set of transitions", () => {
    expect(sameFinishSettings(s("slam", ["dip"]), s("slam", ["dip", "zoom"]))).toBe(false);
    expect(sameFinishSettings(s("slam", ["dip", "flash"]), s("slam", ["dip", "zoom"]))).toBe(false);
    expect(sameFinishSettings(s("slam", []), s("slam", []))).toBe(true);
  });
});

describe("a reel that is being finished (D728)", () => {
  it("is working while its clip is finished", () => expect(reelGroup({ status: "ready", clip: "ready", finish: "working" })).toBe("working"));
  it("needs you when its finish failed", () => expect(reelGroup({ status: "ready", clip: "ready", finish: "failed" })).toBe("needs_you"));
  it("is done once it is finished", () => expect(reelGroup({ status: "ready", clip: "ready", finish: "done" })).toBe("done"));
  it("is done with a ready clip and no finish, as before", () => expect(reelGroup({ status: "ready", clip: "ready", finish: null })).toBe("done"));
  it("is working while a clip is made again, whatever the older finish says", () => expect(reelGroup({ status: "ready", clip: "making", finish: "failed" })).toBe("working"));
  it("still needs you for a failed clip", () => expect(reelGroup({ status: "ready", clip: "failed", finish: null })).toBe("needs_you"));
  it("knows a board whose newest clip is being finished", () => {
    const clip = (status: "ready" | "making" | "failed", finish: "working" | "done" | null) => ({ status, finish: finish ? { status: finish } : null });
    expect(isReelFinishing({ clips: [clip("ready", "done"), clip("ready", "working")] })).toBe(true);
    expect(isReelFinishing({ clips: [clip("ready", "working"), clip("ready", "done")] })).toBe(false);
    expect(isReelFinishing({ clips: [clip("ready", "working"), clip("making", null)] })).toBe(false);
    expect(isReelFinishing({ clips: [] })).toBe(false);
    // Make it again that failed: the board still shows the ready clip being finished, so it still counts.
    expect(isReelFinishing({ clips: [clip("ready", "working"), clip("failed", null)] })).toBe(true);
    expect(isReelFinishing({ clips: [clip("ready", "working"), clip("ready", "done"), clip("failed", null)] })).toBe(false);
  });
});

describe("the end card a finish should have", () => {
  const WORDS: EndWords = { line: "Glow", button: "Shop now", where: "On Nykaa" };
  const EMPTY: EndWords = { line: "", button: "", where: "On Nykaa" };
  const settings: FinishSettings = { captionStyle: "slam", transitions: [], endCard: "over", useName: false };
  const now = (over: Partial<{ settings: Partial<FinishSettings>; words: EndWords | null; hasLogo: boolean }> = {}) =>
    ({ words: over.words === undefined ? WORDS : over.words, hasLogo: over.hasLogo ?? true, settings: { ...settings, ...over.settings } });

  it("is off when the look is None, whatever else", () =>
    expect(expectedEnd(now({ settings: { endCard: "none" }, hasLogo: false, words: null }))).toEqual({ state: "off" }));
  it("waits when the brand has no logo and the name was not chosen", () =>
    expect(expectedEnd(now({ hasLogo: false, words: null }))).toEqual({ state: "waiting" }));
  it("has no words when the line and the button are both empty", () => {
    expect(expectedEnd(now({ words: null }))).toEqual({ state: "no-words" });
    expect(expectedEnd(now({ words: EMPTY }))).toEqual({ state: "no-words" });
  });
  it("is made with the logo", () => expect(expectedEnd(now())).toEqual({ state: "made", words: WORDS, mark: "logo" }));
  it("is made when only one of the line and the button is there", () => {
    const words = { line: "", button: "Shop now", where: "" };
    expect(expectedEnd(now({ words }))).toEqual({ state: "made", words, mark: "logo" });
  });
  it("is made with the name when the logo was skipped, and with the logo once the brand has one", () => {
    expect(expectedEnd(now({ settings: { useName: true }, hasLogo: false }))).toMatchObject({ state: "made", mark: "name" });
    expect(expectedEnd(now({ settings: { useName: true } }))).toMatchObject({ state: "made", mark: "logo" });
  });

  const made = { settings, end: { state: "made", words: WORDS, mark: "logo" } as const };
  it("a finish made before end cards is current while its settings are the same, logo or not", () => {
    expect(finishIsCurrent({ settings, end: null }, now({ words: null }))).toBe(true);
    expect(finishIsCurrent({ settings, end: null }, now({ hasLogo: false, words: null }))).toBe(true);
    expect(finishIsCurrent({ settings, end: null }, now({ words: EMPTY }))).toBe(true);
    expect(finishIsCurrent({ settings, end: null }, now({ settings: { endCard: "card" } }))).toBe(false);
  });
  it("a finish made before end cards is not current once its reel has a line or a button", () => {
    expect(finishIsCurrent({ settings, end: null }, now())).toBe(false);
    expect(finishIsCurrent({ settings, end: null }, now({ words: { line: "", button: "Shop now", where: "" } }))).toBe(false);
  });
  it("an end card that could not be made is never current while the look is not None", () => {
    for (const over of [{}, { words: null }, { hasLogo: false }, { settings: { useName: true }, hasLogo: false }]) {
      const at = now(over);
      expect(finishIsCurrent({ settings: at.settings, end: { state: "failed" } }, at)).toBe(false);
    }
  });
  it("waits for a logo with a look that shows one, no logo, and no skip", () => {
    expect(endWaits(settings, false)).toBe(true);
    expect(endWaits(settings, true)).toBe(false);
    expect(endWaits({ ...settings, useName: true }, false)).toBe(false);
    expect(endWaits({ ...settings, endCard: "none" }, false)).toBe(false);
  });
  it("a finish that waited is no longer current once the brand has a logo", () => {
    expect(finishIsCurrent({ settings, end: { state: "waiting" } }, now({ hasLogo: false }))).toBe(true);
    expect(finishIsCurrent({ settings, end: { state: "waiting" } }, now({ hasLogo: true }))).toBe(false);
  });
  it("a finish with no words is no longer current once a line is typed", () => {
    expect(finishIsCurrent({ settings, end: { state: "no-words" } }, now({ words: null }))).toBe(true);
    expect(finishIsCurrent({ settings, end: { state: "no-words" } }, now({ words: { line: "Glow", button: "", where: "" } }))).toBe(false);
  });
  it("a made end card stays current when only the logo's file changed", () => expect(finishIsCurrent(made, now())).toBe(true));
  it("a made end card is not current when a word or the mark differs", () => {
    for (const words of [{ ...WORDS, line: "Glow!" }, { ...WORDS, button: "Buy" }, { ...WORDS, where: "" }]) expect(finishIsCurrent(made, now({ words }))).toBe(false);
    expect(finishIsCurrent({ settings, end: { ...made.end, mark: "name" } }, now())).toBe(false);
  });
  it("a finish made with the name after a skip is current until the brand has a logo", () => {
    const skipped = { settings: { ...settings, useName: true }, end: { state: "made", words: WORDS, mark: "name" } as const };
    expect(finishIsCurrent(skipped, now({ settings: { useName: true }, hasLogo: false }))).toBe(true);
    expect(finishIsCurrent(skipped, now({ settings: { useName: true } }))).toBe(false);
  });
  it("a logo that could not be used is not a changed setting: the brand's name made in its place is current", () => {
    const name = { state: "made", words: WORDS, mark: "name" } as const;
    expect(finishIsCurrent({ settings, end: { ...name, unusable: true } }, now())).toBe(true);
    expect(finishIsCurrent({ settings, end: name }, now())).toBe(false);
    expect(finishIsCurrent({ settings, end: { ...name, unusable: true } }, now({ words: { ...WORDS, line: "Glow!" } }))).toBe(false);
  });
  it("is not current while its transitions were never chosen and a tile is on (D740)", () => {
    expect(finishIsCurrent({ ...made, owesTransitions: true }, now({ settings: { transitions: ["dip"] } }))).toBe(false);
    const off = { ...settings, transitions: [] };
    expect(finishIsCurrent({ ...made, settings: off, owesTransitions: true }, now({ settings: { transitions: [] } }))).toBe(true);
  });
  describe("why Finish again is offered", () => {
    const name = { state: "made", words: WORDS, mark: "name" } as const;
    it("nothing, while the finished file is what a finish made now would give", () => {
      expect(finishAgainFor(made, now())).toBeNull();
      expect(finishAgainFor({ settings, end: { state: "waiting" } }, now({ hasLogo: false }))).toBeNull();
    });
    it("a setting or a word that differs comes first, whatever the end card", () => {
      expect(finishAgainFor(made, now({ settings: { captionStyle: "none" } }))).toBe("settings");
      expect(finishAgainFor(made, now({ words: { ...WORDS, line: "Glow!" } }))).toBe("settings");
      expect(finishAgainFor(made, now({ words: { line: "", button: "", where: "" } }))).toBe("settings");
      expect(finishAgainFor({ settings, end: name }, now({ words: { ...WORDS, line: "Glow!" } }))).toBe("settings");
      // Words typed where there were none.
      expect(finishAgainFor({ settings, end: null }, now())).toBe("settings");
      expect(finishAgainFor({ settings, end: { state: "no-words" } }, now())).toBe("settings");
    });
    it("the brand has a logo by now: the finish waited for it, or was made with the name", () => {
      expect(finishAgainFor({ settings, end: { state: "waiting" } }, now())).toBe("logo");
      expect(finishAgainFor({ settings: { ...settings, useName: true }, end: name }, now({ settings: { useName: true } }))).toBe("logo");
    });
    it("any other end card that is not there: words not kept, or one that could not be made", () => {
      expect(finishAgainFor(made, now({ words: null }))).toBe("end-card");
      expect(finishAgainFor({ settings, end: { state: "failed" } }, now())).toBe("end-card");
      expect(finishAgainFor({ settings, end: { state: "failed" } }, now({ words: null, hasLogo: false }))).toBe("end-card");
    });
  });
  it("is not current when the settings differ", () => expect(finishIsCurrent(made, now({ settings: { captionStyle: "none" } }))).toBe(false));
});

describe("a reel waiting for a logo", () => {
  it("needs you once its clip is finished", () => {
    expect(reelGroup({ status: "ready", clip: "ready", finish: "done", waits: true })).toBe("needs_you");
    expect(reelGroup({ status: "ready", clip: "ready", finish: "done", waits: false })).toBe("done");
  });
  it("is still working while the finish is worked on", () => expect(reelGroup({ status: "ready", clip: "ready", finish: "working", waits: true })).toBe("working"));
});
