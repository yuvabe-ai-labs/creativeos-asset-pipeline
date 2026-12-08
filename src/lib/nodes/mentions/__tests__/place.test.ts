import { describe, it, expect } from "vitest";
import { placeMentions, withoutChips } from "../place";
import { buildRoster } from "../roster";

const roster = buildRoster([
  { id: "a1", url: "u1", source: "avatar", name: "Ananya" },
  { id: "a1:sheet", url: "u2", source: "avatar-sheet", name: "Ananya" },
  { id: "p1", url: "u3", source: "product", name: "Red sliders" },
], new Map());
const beat = (text: string, mentions: Array<[string, string]>) => ({ cutId: "c1", text, mentions: mentions.map(([ref, phrase]) => ({ ref, phrase })) });

describe("placeMentions", () => {
  it("puts the stored chip right after each phrase", () => {
    expect(placeMentions(beat("Ananya lifts the red sliders.", [["ananya", "Ananya"], ["red-sliders", "the red sliders"]]), roster, new Set()))
      .toBe("Ananya @[Avatar: Ananya](a1) lifts the red sliders @[Product: Red sliders](p1).");
  });
  it("places one chip per thing: a front and a sheet of one person give one chip", () => {
    expect(placeMentions(beat("Ananya waves at Ananya's reflection.", [["ananya", "Ananya"], ["ananya-sheet", "Ananya's reflection"]]), roster, new Set()))
      .toBe("Ananya @[Avatar: Ananya](a1) waves at Ananya's reflection.");
  });
  it("uses the first match of a phrase that appears twice", () => {
    expect(placeMentions(beat("Ananya, then Ananya again.", [["ananya", "Ananya"]]), roster, new Set()))
      .toBe("Ananya @[Avatar: Ananya](a1), then Ananya again.");
  });
  it("skips overlapping phrases and dropped mentions", () => {
    expect(placeMentions(beat("the red sliders shine", [["red-sliders", "the red sliders"], ["ananya", "red"]]), roster, new Set()))
      .toBe("the red sliders @[Product: Red sliders](p1) shine");
    expect(placeMentions(beat("Ananya waves.", [["ananya", "Ananya"]]), roster, new Set(["c1|ananya"]))).toBe("Ananya waves.");
  });
});

describe("placeMentions word edges", () => {
  it("never places a chip inside a longer word", () => {
    expect(placeMentions(beat("Ananya waves.", [["ananya", "Ana"]]), roster, new Set())).toBe("Ananya waves.");
  });
  it("matches a phrase in a different case and ends the chip at the right offset", () => {
    expect(placeMentions(beat("The Red Sliders shine.", [["red-sliders", "the red sliders"]]), roster, new Set()))
      .toBe("The Red Sliders @[Product: Red sliders](p1) shine.");
  });
  it("places a chip on a phrase at the very start and very end of the text", () => {
    expect(placeMentions(beat("Ananya waves", [["ananya", "Ananya"]]), roster, new Set())).toBe("Ananya @[Avatar: Ananya](a1) waves");
    expect(placeMentions(beat("She lifts the red sliders", [["red-sliders", "the red sliders"]]), roster, new Set()))
      .toBe("She lifts the red sliders @[Product: Red sliders](p1)");
  });
});

describe("withoutChips", () => {
  it("leaves the phrase and removes the chip, for the writer to read", () => {
    expect(withoutChips("Ananya @[Avatar: Ananya](a1) lifts the red sliders @[Product: Red sliders](p1).")).toBe("Ananya lifts the red sliders.");
  });
});
