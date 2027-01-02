import { describe, it, expect } from "vitest";
import { PULL_FAILED } from "../../constants";
import { isPulling, isPullLive, pulledFacts, pullLines } from "../view";
import type { PulledClip } from "../types";

const clipUrl = "https://storage.example/templates/clips/2b1b1b1b-1b1b-4b1b-8b1b-1b1b1b1b1b1b.mp4";
const pinPulled: PulledClip = {
  clipUrl,
  source: { url: "https://in.pinterest.com/pin/1/", by: "RMS_Studiozz", title: "Ghan Magic Face Wash", description: "Saffron" },
  measured: { lengthSeconds: 20, cuts: [3, 6] },
};
const reelPulled: PulledClip = {
  clipUrl,
  source: { url: "https://www.instagram.com/reel/DZF-BbBxWJl/", by: "some.brand", title: "", description: "Night routine #glow" },
  measured: { lengthSeconds: 17, cuts: [] },
};

describe("pullLines", () => {
  it("has a line from the first moment, keeps finished steps and moves the current one", () => {
    expect(pullLines(undefined)).toEqual([{ text: "Starting…", state: "running" }]);
    expect(pullLines({ from: "pin", status: "running", phase: "Getting the video…", error: null, pulled: null }))
      .toEqual([{ text: "Opened the pin", state: "done" }, { text: "Getting the video…", state: "running" }]);
  });
  it("an upload has no pin steps", () => {
    expect(pullLines({ from: "upload", status: "running", phase: "Measuring the cuts…", error: null, pulled: null }))
      .toEqual([{ text: "Measuring the cuts…", state: "running" }]);
  });
  it("a reel has its own steps, whatever page is showing them", () => {
    expect(pullLines({ from: "reel", status: "running", phase: "Opening the reel…", error: null, pulled: null }))
      .toEqual([{ text: "Opening the reel…", state: "running" }]);
    expect(pullLines({ from: "reel", status: "running", phase: "Getting the video…", error: null, pulled: null }))
      .toEqual([{ text: "Opened the reel", state: "done" }, { text: "Getting the video…", state: "running" }]);
    expect(pullLines({ from: "reel", status: "succeeded", phase: "Video ready", error: null, pulled: reelPulled })).toEqual([
      { text: "Opened the reel", state: "done" }, { text: "Got the video from the reel", state: "done" }, { text: "Measured the cuts", state: "done" }]);
  });
  it("ends with every step done, or with the failure's sentence", () => {
    expect(pullLines({ from: "pin", status: "succeeded", phase: "Video ready", error: null, pulled: pinPulled })).toEqual([
      { text: "Opened the pin", state: "done" }, { text: "Got the video from the pin", state: "done" }, { text: "Measured the cuts", state: "done" }]);
    expect(pullLines({ from: "pin", status: "failed", phase: null, error: "That pin has no video we can get. Upload the video instead.", pulled: null }))
      .toEqual([{ text: "That pin has no video we can get. Upload the video instead.", state: "failed" }]);
    expect(pullLines({ from: "upload", status: "failed", phase: null, error: null, pulled: null })).toEqual([{ text: PULL_FAILED, state: "failed" }]);
  });
  it("is live until the job ends", () => {
    expect(isPullLive(undefined)).toBe(true);
    expect(isPullLive({ from: "pin", status: "running", phase: null, error: null, pulled: null })).toBe(true);
    expect(isPullLive({ from: "pin", status: "succeeded", phase: null, error: null, pulled: pinPulled })).toBe(false);
  });
});

describe("pulledFacts", () => {
  it("lists what came from the pin and what was measured", () => {
    expect(pulledFacts(pinPulled)).toEqual([
      { label: "Title", value: "Ghan Magic Face Wash", unused: true }, { label: "Description", value: "Saffron", unused: true },
      { label: "Posted by", value: "RMS_Studiozz" }, { label: "From", value: "https://in.pinterest.com/pin/1/" },
      { label: "Length", value: "20 s" }, { label: "Shots", value: "3, cutting at 3 and 6 s" }]);
  });
  it("says when the video couldn't be measured, and when it has no cuts", () => {
    expect(pulledFacts({ clipUrl, source: null, measured: null })).toEqual([{ label: "Length", value: "Couldn't measure this video" }]);
    expect(pulledFacts({ clipUrl, source: null, measured: { lengthSeconds: 12, cuts: [] } }))
      .toEqual([{ label: "Length", value: "12 s" }, { label: "Shots", value: "1, with no cuts" }]);
    expect(pulledFacts({ clipUrl, source: null, measured: { lengthSeconds: 12.5, cuts: [1.5, 4, 9.2] } })[1])
      .toEqual({ label: "Shots", value: "4, cutting at 1.5, 4 and 9.2 s" });
  });
  it("lists a reel's caption and account, with no title", () => {
    expect(pulledFacts(reelPulled)).toEqual([
      { label: "Description", value: "Night routine #glow", unused: true }, { label: "Posted by", value: "some.brand" },
      { label: "From", value: "https://www.instagram.com/reel/DZF-BbBxWJl/" }, { label: "Length", value: "17 s" }, { label: "Shots", value: "1, with no cuts" }]);
  });
  it("leaves out words the pin did not have", () => {
    const facts = pulledFacts({ ...pinPulled, source: { url: "https://in.pinterest.com/pin/1/", by: "", title: "", description: "" } });
    expect(facts.map((f) => f.label)).toEqual(["From", "Length", "Shots"]);
  });
});

describe("isPulling: whether a pull is under way", () => {
  const idle = { starting: false, failed: false, pulled: null, following: false, live: false };
  it("a pending start counts as pulling, whatever an earlier pull brought back or how it ended", () => {
    expect(isPulling({ ...idle, starting: true })).toBe(true);
    expect(isPulling({ ...idle, starting: true, pulled: pinPulled, following: true })).toBe(true);
    expect(isPulling({ ...idle, starting: true, failed: true, following: true })).toBe(true);
  });
  it("a followed pull that is still live counts, until it brings a video back or fails", () => {
    expect(isPulling({ ...idle, following: true, live: true })).toBe(true);
    expect(isPulling({ ...idle, following: true, live: true, pulled: pinPulled })).toBe(false);
    expect(isPulling({ ...idle, following: true, live: true, failed: true })).toBe(false);
  });
  it("nothing followed and nothing starting is not pulling", () => {
    expect(isPulling(idle)).toBe(false);
    expect(isPulling({ ...idle, live: true })).toBe(false);
  });
});
