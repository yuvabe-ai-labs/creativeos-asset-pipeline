import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pageHtml, renderVars } from "../page";

describe("the finish page for one clip", () => {
  const CARD = { clipSeconds: 20.0123, total: 22.6123, endStart: 20.0123, endSeconds: 2.6 };
  it("writes the clip's length, the whole length and the end card's time wherever the page names them", () => {
    expect(pageHtml('<r d="__TOTAL__"><v d="__SECONDS__"> __SECONDS__ <e s="__END_START__" d="__END_SECONDS__">', CARD))
      .toBe('<r d="22.612"><v d="20.012"> 20.012 <e s="20.012" d="2.600">');
  });
  it("with no end card its layer still has a real length: the clip's, from the start", () => {
    expect(pageHtml("__SECONDS__ __TOTAL__ __END_START__ __END_SECONDS__", { clipSeconds: 20, total: 20, endStart: 0, endSeconds: 0 })).toBe("20.000 20.000 0.000 20.000");
  });
  it.each(["__SECONDS__", "__TOTAL__", "__END_START__", "__END_SECONDS__"])("refuses a page that is missing %s", (token) => {
    const all = "__SECONDS__ __TOTAL__ __END_START__ __END_SECONDS__";
    expect(() => pageHtml(all, CARD)).not.toThrow();
    expect(() => pageHtml(all.replace(token, ""), CARD)).toThrow(token);
  });
  it("the page itself names all four, and none is left once they are written", () => {
    const template = readFileSync(path.join(process.cwd(), "public/reel-finish/index.template.html"), "utf8");
    expect(pageHtml(template, CARD)).not.toMatch(/__[A-Z_]+__/);
  });
  it("hands the heard words, the style, the stressed words and what was found in the clip to the page as strings", () => {
    const look = { cuts: [2.5], frames: [{ t: 0, found: [{ kind: "face" as const, x: 1, y: 2, w: 3, h: 4 }] }] };
    expect(renderVars([{ text: "Hi", start: 0, end: 0.3 }], "slam", [2], look))
      .toEqual({ words: '[{"text":"Hi","start":0,"end":0.3}]', style: "slam", stressed: "[2]", look: '{"cuts":[2.5],"frames":[{"t":0,"found":[{"kind":"face","x":1,"y":2,"w":3,"h":4}]}]}', transitions: "null", end: "null" });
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
  it("hands the end card to the page as JSON text, and \"null\" when there is none", () => {
    const end = { kind: "over", words: { line: "Glow", button: "Shop now", where: "" }, mark: "logo", brandName: "DermDoc", logo: "logo.png", last: null };
    expect(JSON.parse(renderVars([], "none", [], null, null, end).end)).toEqual(end);
    expect(renderVars([], "none", [], null, null, null).end).toBe("null");
    expect(renderVars([], "none", [], null).end).toBe("null");
  });
  it("the page declares every variable it is handed", () => {
    const template = readFileSync(path.join(process.cwd(), "public/reel-finish/index.template.html"), "utf8");
    const handed = Object.keys(renderVars([], "slam", [], null));
    expect(handed).toEqual(["words", "style", "stressed", "look", "transitions", "end"]);
    for (const id of handed) expect(template).toContain(`{"id":"${id}","type":"string"`);
    // With no look handed, the page's own default is "not looked at".
    expect(template).toContain(`{"id":"look","type":"string","label":"Where the product, its label and faces are, as JSON","default":"null"}`);
  });
});
