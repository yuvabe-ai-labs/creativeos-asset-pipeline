import { describe, it, expect } from "vitest";
import { checkMentions, retryFeedback, droppedNotes, PERSONAL_NAME, findPhrase } from "../check";
import { buildRoster } from "../roster";

const roster = buildRoster([
  { id: "a1", url: "u-a1", source: "avatar", name: "Ananya" },
  { id: "f1", url: "u-f1", source: "upload", name: "photo_1.jpg" },
  { id: "s1", url: "u-s1", source: "storyboard", name: "S1 storyboard" },
  { id: "p1", url: "u-p1", source: "product", name: "Red sliders" },
], new Map([["u-f1", { kind: "person" as const, name: "unnamed person", about: "Woman in a mustard kurta" }]]));

const beat = (text: string, mentions: Array<[string, string]>) => ({ cutId: "c1", text, mentions: mentions.map(([ref, phrase]) => ({ ref, phrase })) });

describe("checkMentions", () => {
  it("accepts a phrase in the beat, in any case", () => {
    expect(checkMentions([beat("Ananya lifts the Red Sliders.", [["ananya", "Ananya"], ["red-sliders", "the red sliders"]])], roster)).toEqual([]);
  });
  it("refuses a phrase that is not in the beat", () => {
    expect(checkMentions([beat("Ananya waves.", [["red-sliders", "the crimson slides"]])], roster).map((p) => p.kind)).toEqual(["phrase"]);
  });
  it("refuses a phrase that is only part of a longer word", () => {
    expect(checkMentions([beat("Ananya waves.", [["ananya", "Ana"]])], roster).map((p) => p.kind)).toEqual(["phrase"]);
  });
  it("refuses a pronoun", () => {
    expect(checkMentions([beat("She waves.", [["ananya", "She"]])], roster).map((p) => p.kind)).toEqual(["pronoun"]);
  });
  it("refuses an unnamed person linked to a personal name, and keeps a description", () => {
    expect(checkMentions([beat("Priya waves.", [["unnamed-person", "Priya"]])], roster).map((p) => p.kind)).toEqual(["unnamed-person"]);
    expect(checkMentions([beat("The woman in the kurta waves.", [["unnamed-person", "The woman in the kurta"]])], roster)).toEqual([]);
  });
  it("refuses a storyboard", () => {
    expect(checkMentions([beat("Ananya on the sofa.", [["s1-storyboard", "the sofa"]])], roster).map((p) => p.kind)).toEqual(["guide"]);
    expect(checkMentions([beat("Ananya on the sofa.", [["s1-storyboard", "Ananya"]])], roster).map((p) => p.kind)).toEqual(["guide"]);
  });
});

describe("findPhrase", () => {
  it("skips a match inside a longer word", () => {
    expect(findPhrase("tired red sliders", "red")).toBe(6);
  });
  it("returns -1 for a match only inside longer words, or an empty phrase", () => {
    expect(findPhrase("Ananya waves.", "Ana")).toBe(-1);
    expect(findPhrase("Ananya waves.", "  ")).toBe(-1);
  });
  it("matches at the very start and very end of the text", () => {
    expect(findPhrase("Ananya waves", "Ananya")).toBe(0);
    expect(findPhrase("She lifts Ananya", "Ananya")).toBe(10);
  });
  it("falls back to a case-insensitive match with clean edges", () => {
    expect(findPhrase("The Red Sliders shine.", "the red sliders")).toBe(0);
  });
});

describe("PERSONAL_NAME", () => {
  it("matches names, not descriptions", () => {
    expect(["Priya", "Alya 2", "Mary Joseph"].every((s) => PERSONAL_NAME.test(s))).toBe(true);
    expect(["the Skincare Model's hand", "her friend", "a young woman", "The woman in the kurta"].some((s) => PERSONAL_NAME.test(s))).toBe(false);
  });
});

describe("retryFeedback and droppedNotes", () => {
  const problems = checkMentions([beat("She waves.", [["ananya", "She"]])], roster);
  it("names the shot and the handle, never the picture's label", () => {
    const f = retryFeedback(problems, ["c1"]);
    expect(f).toContain("Shot 1 (cutId c1):");
    expect(f).toContain("`ananya`");
    expect(f).not.toContain("avatar");
  });
  it("writes one plain note per dropped mention", () => {
    expect(droppedNotes(problems, ["c1"])).toEqual(["Shot 1: “She” could not be linked to a picture."]);
  });
});

describe("guide cards and retry wording", () => {
  it("refuses an upload whose card kind is style, logo or storyboard", () => {
    for (const kind of ["style", "logo", "storyboard"] as const) {
      const r = buildRoster([{ id: "f9", url: "u9", source: "upload", name: "ref.png" }], new Map([["u9", { kind, name: "Mood board", about: "Colours only" }]]));
      const ps = checkMentions([beat("The mood board glows.", [[r[0].handle, "The mood board"]])], r);
      expect(ps.map((p) => p.kind)).toEqual(["guide"]);
    }
  });
  it("does not refuse a product card", () => {
    const r = buildRoster([{ id: "f9", url: "u9", source: "upload", name: "ref.png" }], new Map([["u9", { kind: "product" as const, name: "Chai pouch", about: "Red pouch" }]]));
    expect(checkMentions([beat("The Chai pouch glows.", [[r[0].handle, "Chai pouch"]])], r)).toEqual([]);
  });
  it("asks for the whole plan or for the beat", () => {
    const ps = checkMentions([beat("She waves.", [["ananya", "She"]])], roster);
    expect(retryFeedback(ps, ["c1"])).toContain("return the whole plan again");
    expect(retryFeedback(ps, ["c1"], false)).toContain("return the beat again");
    expect(retryFeedback(ps, ["c1"], false)).not.toContain("whole plan");
  });
});
