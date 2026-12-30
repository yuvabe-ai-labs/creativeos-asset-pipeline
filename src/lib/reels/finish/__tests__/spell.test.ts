import { describe, expect, it } from "vitest";
import type { HeardWord } from "../../schema";
import { spellFromScript } from "../spell";

const heard = (text: string): HeardWord[] => text.split(" ").map((t, i) => ({ text: t, start: i * 0.4, end: i * 0.4 + 0.3 }));
const texts = (words: HeardWord[]) => words.map((w) => w.text).join(" ");

describe("a heard word takes the script's spelling", () => {
  it("an exact match keeps its times and takes the script's capitals", () => {
    const input = heard("try dermdoc today");
    const { words, strangers } = spellFromScript(input, ["Try DermDoc today"]);
    expect(texts(words)).toBe("Try DermDoc today");
    expect(words.map((w) => [w.start, w.end])).toEqual(input.map((w) => [w.start, w.end]));
    expect(strangers).toEqual([]);
  });
  it("a name heard wrong between two words that match takes the script's spelling", () => {
    const { words, strangers } = spellFromScript(heard("I love Purple cream"), ["I love Purplle cream"]);
    expect(texts(words)).toBe("I love Purplle cream");
    expect(strangers).toEqual([]);
  });
  it("a number heard as digits takes the script's word, in a gap of equal length", () => {
    const { words, strangers } = spellFromScript(heard("for 12 hours"), ["For twelve hours"]);
    expect(texts(words)).toBe("For twelve hours");
    expect(strangers).toEqual([]);
  });
  it("an ad-lib, where the gaps are not the same length, is a stranger and keeps its spelling", () => {
    const { words, strangers } = spellFromScript(heard("I um really love it"), ["I love it"]);
    expect(texts(words)).toBe("I um really love it");
    expect(strangers).toEqual([1, 2]);
  });
  it("a word the script has somewhere else is not a stranger", () => {
    const { strangers } = spellFromScript(heard("love it love"), ["I love it", "so much"]);
    expect(strangers).toEqual([]);
  });
  it("a line of the script nobody said changes nothing", () => {
    const { words, strangers } = spellFromScript(heard("soft skin"), ["Soft skin", "Every single day"]);
    expect(texts(words)).toBe("Soft skin");
    expect(strangers).toEqual([]);
  });
  it("the script's lines are read in shot order, across lines", () => {
    const { words } = spellFromScript(heard("meet dermdoc your skin's friend"), ["Meet DermDoc.", "Your skin's friend."]);
    expect(texts(words)).toBe("Meet DermDoc Your skin's friend");
  });
  it("takes the script's letters without its punctuation, keeps an apostrophe, and keeps the punctuation that was heard", () => {
    const { words } = spellFromScript(heard("that's dermdoc. ok"), ["“That's DermDoc,” ok!"]);
    expect(texts(words)).toBe("That's DermDoc. ok");
  });
  it("with no script, gives back what was heard and stops nothing", () => {
    const input = heard("anything at all");
    expect(spellFromScript(input, [])).toEqual({ words: input, strangers: [] });
    expect(spellFromScript(input, ["", "  "])).toEqual({ words: input, strangers: [] });
  });
});
