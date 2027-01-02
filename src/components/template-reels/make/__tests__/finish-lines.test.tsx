import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ClipFinish } from "@/lib/reels/schema";
import { FinishLines, finishLines } from "../finish-lines";
import { DEFAULT_TRANSITIONS } from "@/lib/reels/constants";

const finish = (steps: ClipFinish["steps"]): ClipFinish => ({ status: "working", url: null, steps, error: null, noVoice: false, faults: [], notes: [], madeWith: null, end: null });
const text = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("FinishLines", () => {
  it("shows a done step with its result and the running one", () => {
    const markup = renderToStaticMarkup(<FinishLines finish={finish([{ key: "listen", result: "48 words heard" }, { key: "render", result: null }])} />);
    expect(text(markup)).toContain("Listened to the clip");
    expect(text(markup)).toContain("48 words heard");
    expect(text(markup)).toContain("Making the finished reel…");
  });
  it("marks the step without a result as running and the others as done", () => {
    expect(finishLines(finish([{ key: "listen", result: "48 words heard" }, { key: "render", result: null }])).map((l) => l.state)).toEqual(["done", "running"]);
  });
  it("before the first step is written, says it is listening", () => {
    expect(finishLines(finish([]))).toEqual([{ text: "Listening to the clip…", state: "running" }]);
  });

  it("a finished reel being made again never says it is listening: the clip is not listened to twice", () => {
    expect(finishLines({ ...finish([]), madeWith: { captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false } })).toEqual([{ text: "Finishing the reel again…", state: "running" }]);
  });
});
