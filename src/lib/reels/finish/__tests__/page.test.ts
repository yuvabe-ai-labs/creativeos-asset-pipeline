import { describe, expect, it } from "vitest";
import { pageHtml, renderVars } from "../page";

describe("the finish page for one clip", () => {
  it("writes the clip's length wherever the page names a duration", () => {
    expect(pageHtml('<v data-duration="__SECONDS__"> __SECONDS__', 20.0123)).toBe('<v data-duration="20.012"> 20.012');
  });
  it("refuses a page that names no duration", () => {
    expect(() => pageHtml("<v></v>", 20)).toThrow(/__SECONDS__/);
  });
  it("hands the heard words to the page as one string", () => {
    expect(renderVars([{ text: "Hi", start: 0, end: 0.3 }])).toEqual({ words: '[{"text":"Hi","start":0,"end":0.3}]' });
  });
});
