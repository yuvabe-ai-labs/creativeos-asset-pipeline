import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ClipLines, clipLines } from "../clip-lines";

// D744 — what is happening while a clip is made, in the same lines a finish shows.
const text = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("clipLines", () => {
  it("a clip with no steps is being made", () => expect(clipLines([])).toEqual([{ text: "Making the clip…", state: "running" }]));
  it("the prompt is being written", () => expect(clipLines([{ key: "prompt", result: null }])).toEqual([{ text: "Writing the prompt…", state: "running" }]));
  it("the prompt is written and the clip is being made", () =>
    expect(clipLines([{ key: "prompt", result: "In Seedance's own form" }, { key: "clip", result: null }])).toEqual([
      { text: "Prompt written · In Seedance's own form", state: "done" }, { text: "Making the clip…", state: "running" }]));
  it("says so when the rewrite was not used", () =>
    expect(clipLines([{ key: "prompt", result: "The rewrite could not be used, so the app's own prompt was sent" }, { key: "clip", result: null }])[0])
      .toEqual({ text: "Prompt written · The rewrite could not be used, so the app's own prompt was sent", state: "done" }));
});

describe("ClipLines", () => {
  it("draws each step as a line", () => {
    const markup = text(renderToStaticMarkup(<ClipLines steps={[{ key: "prompt", result: "In Seedance's own form" }, { key: "clip", result: null }]} />));
    expect(markup).toContain("Prompt written · In Seedance's own form");
    expect(markup).toContain("Making the clip…");
  });
});
