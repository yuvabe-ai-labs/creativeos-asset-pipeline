import { describe, it, expect } from "vitest";
import { isPageLive, pageLines } from "../view";
import type { PageStatus } from "../types";

const status = (over: Partial<PageStatus>): PageStatus => ({ status: "running", phase: null, error: null, url: "https://shop.example/p", pictures: null, hasWords: false, ...over });

describe("pageLines", () => {
  it("has a line from the first moment", () => {
    expect(pageLines(undefined, true)).toEqual([{ text: "Starting…", state: "running" }]);
    expect(pageLines(status({ phase: null }), false)).toEqual([{ text: "Starting…", state: "running" }]);
    expect(pageLines(status({ status: "queued", phase: "Queued…" }), false)).toEqual([{ text: "Queued…", state: "running" }]);
  });
  it("shows finished steps and the one that is running", () => {
    expect(pageLines(status({ phase: "Bringing in the pictures…" }), false)).toEqual([
      { text: "Opened the page", state: "done" }, { text: "Read the page", state: "done" }, { text: "Bringing in the pictures…", state: "running" }]);
  });
  it("ends on how many pictures came, or says there were none", () => {
    const pics = [{ url: "a", gallery: true }, { url: "b", gallery: false }];
    expect(pageLines(status({ status: "succeeded", pictures: pics, hasWords: true }), false)).toEqual([{ text: "2 pictures from the page. Tick the ones to use.", state: "done" }]);
    expect(pageLines(status({ status: "succeeded", pictures: [pics[0]], hasWords: true }), false)).toEqual([{ text: "1 picture from the page. Tick it to use it.", state: "done" }]);
    expect(pageLines(status({ status: "succeeded", pictures: [], hasWords: true }), false)).toEqual([{ text: "No pictures found on that page. Its words will still be used.", state: "done" }]);
  });
  it("says why it failed", () => {
    expect(pageLines(status({ status: "failed", error: "Couldn't read that page. Add pictures instead." }), false)).toEqual([{ text: "Couldn't read that page. Add pictures instead.", state: "failed" }]);
    expect(pageLines(status({ status: "failed", error: null }), false)).toEqual([{ text: "Couldn't read that page. Add pictures instead.", state: "failed" }]);
  });
  it("is live until it ends", () => {
    expect(isPageLive(undefined)).toBe(true);
    expect(isPageLive(status({ status: "queued" }))).toBe(true);
    expect(isPageLive(status({ status: "succeeded" }))).toBe(false);
    expect(isPageLive(status({ status: "failed" }))).toBe(false);
  });
});
