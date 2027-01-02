import { describe, expect, it } from "vitest";
import { reelRowLabel } from "../constants";

describe("reelRowLabel", () => {
  it("names the board's state when it has no clip", () => {
    expect(reelRowLabel({ status: "ready", clip: null, error: null })).toBe("Check the board");
    expect(reelRowLabel({ status: "drawing", clip: null, error: null })).toBe("Drawing the board");
    expect(reelRowLabel({ status: "writing", clip: null, error: null })).toBe("Drawing the board");
  });
  it("gives a failed board's error, else Needs a fix", () => {
    expect(reelRowLabel({ status: "failed", clip: null, error: "Some sketches could not be drawn." })).toBe("Some sketches could not be drawn.");
    expect(reelRowLabel({ status: "failed", clip: null, error: null })).toBe("Needs a fix");
  });
  it("names the clip's state once the board is ready and it has a clip", () => {
    expect(reelRowLabel({ status: "ready", clip: "making", error: null })).toBe("Making the clip");
    expect(reelRowLabel({ status: "ready", clip: "ready", error: null })).toBe("Clip made");
    expect(reelRowLabel({ status: "ready", clip: "failed", error: null })).toBe("Needs a fix");
  });
  it("names the board's state when the board is not ready, whatever its clip", () => {
    expect(reelRowLabel({ status: "drawing", clip: "ready", error: null })).toBe("Drawing the board");
  });
  it("says a reel is being finished, in the list's own words for the rest (board Wa)", () => {
    expect(reelRowLabel({ status: "ready", clip: "ready", error: null, finish: "working" })).toBe("Finishing the reel");
    expect(reelRowLabel({ status: "ready", clip: "ready", error: null, finish: "failed" })).toBe("Needs a fix");
    expect(reelRowLabel({ status: "ready", clip: "ready", error: null, finish: "done" })).toBe("Clip made");
    expect(reelRowLabel({ status: "ready", clip: "ready", error: null, finish: null })).toBe("Clip made");
    // A clip being made again is what the reel is doing now, whatever its older finish says.
    expect(reelRowLabel({ status: "ready", clip: "making", error: null, finish: "failed" })).toBe("Making the clip");
  });
  it("says a finished reel that waits for a logo needs one", () => {
    expect(reelRowLabel({ status: "ready", clip: "ready", error: null, finish: "done", waits: true })).toBe("Needs a logo");
    expect(reelRowLabel({ status: "ready", clip: "ready", error: null, finish: "working", waits: true })).toBe("Finishing the reel");
    expect(reelRowLabel({ status: "ready", clip: "making", error: null, finish: "done", waits: true })).toBe("Making the clip");
  });
});
