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
  it("hands the heard words, the style, the stressed words and what was found in the clip to the page as strings", () => {
    const look = { cuts: [2.5], frames: [{ t: 0, found: [{ kind: "face" as const, x: 1, y: 2, w: 3, h: 4 }] }] };
    expect(renderVars([{ text: "Hi", start: 0, end: 0.3 }], "slam", [2], look))
      .toEqual({ words: '[{"text":"Hi","start":0,"end":0.3}]', style: "slam", stressed: "[2]", look: '{"cuts":[2.5],"frames":[{"t":0,"found":[{"kind":"face","x":1,"y":2,"w":3,"h":4}]}]}', transitions: "null" });
  });
  it("a clip that was not looked at goes to the page as null, so its captions stay at home", () => {
    expect(renderVars([], "slam", [], null).look).toBe("null");
  });
  it("hands which cut gets which transition to the page as JSON text, and \"null\" when there is none", () => {
    const transitions = { cuts: [1.5, 4.2], perCut: [null, "leak"] };
    expect(renderVars([], "none", [], null, transitions).transitions).toBe('{"cuts":[1.5,4.2],"perCut":[null,"leak"]}');
    expect(renderVars([], "slam", [], null, null).transitions).toBe("null");
    expect(renderVars([], "slam", [], null).transitions).toBe("null");
  });
  it("the page declares every variable it is handed", () => {
    const template = readFileSync(path.join(process.cwd(), "public/reel-finish/index.template.html"), "utf8");
    const handed = Object.keys(renderVars([], "slam", [], null));
    expect(handed).toEqual(["words", "style", "stressed", "look", "transitions"]);
    // "transitions" is declared by the page in the next task of part 5 (the page template is not changed here).
    for (const id of handed.filter((h) => h !== "transitions")) expect(template).toContain(`{"id":"${id}","type":"string"`);
    // With no look handed, the page's own default is "not looked at".
    expect(template).toContain(`{"id":"look","type":"string","label":"Where the product, its label and faces are, as JSON","default":"null"}`);
  });
});
