import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pageHtml, renderVars } from "../page";

describe("the finish page for one clip", () => {
  it("writes the clip's length wherever the page names a duration", () => {
    expect(pageHtml('<v data-duration="__SECONDS__"> __SECONDS__', 20.0123)).toBe('<v data-duration="20.012"> 20.012');
  });
  it("refuses a page that names no duration", () => {
    expect(() => pageHtml("<v></v>", 20)).toThrow(/__SECONDS__/);
  });
  it("hands the heard words, the style and the stressed words to the page as strings", () => {
    expect(renderVars([{ text: "Hi", start: 0, end: 0.3 }], "slam", [2]))
      .toEqual({ words: '[{"text":"Hi","start":0,"end":0.3}]', style: "slam", stressed: "[2]" });
  });
  it("the page declares every variable it is handed", () => {
    const template = readFileSync(path.join(process.cwd(), "public/reel-finish/index.template.html"), "utf8");
    for (const id of ["words", "style", "stressed"]) expect(template).toContain(`{"id":"${id}","type":"string"`);
  });
});
