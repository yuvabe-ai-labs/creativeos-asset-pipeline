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
});
