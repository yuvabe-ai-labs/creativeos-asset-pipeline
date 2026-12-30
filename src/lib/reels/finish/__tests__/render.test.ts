import { describe, expect, it } from "vitest";
import { fileFaults, renderArgs } from "../render";

describe("making the finished file", () => {
  it("runs HyperFrames as the proof ran it", () => {
    expect(renderArgs("/tmp/o.mp4")).toEqual(["render", ".", "-c", "index.html", "--variables-file", "vars.json", "-o", "/tmp/o.mp4", "--fps", "24", "--quality", "draft", "--quiet"]);
  });
  it("passes a file of the right shape, length and sound", () => {
    expect(fileFaults({ width: 1080, height: 1920, seconds: 20.08, hasAudio: true }, 20)).toEqual([]);
  });
  it("names each fault of a wrong file", () => {
    expect(fileFaults({ width: 720, height: 1280, seconds: 20.4, hasAudio: false }, 20))
      .toEqual(["size 720x1280, wanted 1080x1920", "20.40 s long, the clip is 20.00 s", "no sound"]);
  });
  it("allows 0.15 s of difference in length, no more", () => {
    expect(fileFaults({ width: 1080, height: 1920, seconds: 20.15, hasAudio: true }, 20)).toEqual([]);
    expect(fileFaults({ width: 1080, height: 1920, seconds: 19.8, hasAudio: true }, 20)).toEqual(["19.80 s long, the clip is 20.00 s"]);
  });
});
