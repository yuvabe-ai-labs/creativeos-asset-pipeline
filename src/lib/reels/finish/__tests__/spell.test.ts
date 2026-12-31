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

describe("a word is respelt only when it is plausibly the same word (review of D732)", () => {
  const spell = (said: string, script: string) => {
    const { words, strangers } = spellFromScript(heard(said), [script]);
    return { text: texts(words), strange: strangers.map((i) => said.split(" ")[i]) };
  };
  it("words that share nothing with the script are never turned into the script", () => {
    expect(spell("hello there my friend", "Buy our new shampoo")).toEqual({ text: "hello there my friend", strange: ["hello", "there", "my", "friend"] });
  });
  it("an ad-lib in a gap of equal length is still found", () => {
    expect(spell("try it um today", "Try Purplle now today")).toEqual({ text: "Try it um today", strange: ["it", "um"] });
  });
  it("words said after the script, as many as the script had left, stay as heard", () => {
    expect(spell("soft skin thanks bye", "Soft skin every day")).toEqual({ text: "Soft skin thanks bye", strange: ["thanks", "bye"] });
  });
  it("a heard dash never becomes a word", () => {
    expect(spell("try - today", "Try Purplle today")).toEqual({ text: "Try - today", strange: [] });
  });
});

describe("words the script does contain are never called strangers (review of D732)", () => {
  const strange = (said: string, script: string) => spellFromScript(heard(said), [script]).strangers;
  it.each([
    ["it lasts twenty five hours", "It lasts 25 hours"],
    ["with SPF 50 inside", "With SPF50 inside"],
    ["with SPF50 inside", "With SPF 50 inside"],
    ["a well known brand", "A well-known brand"],
    ["a well-known brand", "A well known brand"],
    ["you don't need it", "You do not need it"],
    ["you do not need it", "You don't need it"],
    ["it is great", "It's great"],
    ["great really", "Great—really"],
    ["only 499 rupees", "Only ₹499"],
    ["mix and/or match", "Mix and or match"],
  ])("%s, against %s", (said, script) => {
    expect(strange(said, script)).toEqual([]);
  });
  it("a hyphenated script word gives its spelling to the words heard apart", () => {
    expect(texts(spellFromScript(heard("a well known brand"), ["A Well-Known brand"]).words)).toBe("A Well Known brand");
  });
});

describe("every alphabet keeps its letters (review of D732)", () => {
  it("Hindi said as the script has it is unchanged, vowel signs and all", () => {
    const said = "नमस्ते दोस्तों की बात";
    expect(spellFromScript(heard(said), [said])).toEqual({ words: heard(said), strangers: [] });
  });
  it("two Hindi words that differ only by a vowel sign are different words", () => {
    const { words, strangers } = spellFromScript(heard("यह के है"), ["यह की है"]);
    expect(texts(words)).toBe("यह के है");
    expect(strangers).toEqual([1]);
  });
  it("Tamil said as the script has it is unchanged", () => {
    const said = "வணக்கம் நண்பர்களே இது புதியது";
    expect(texts(spellFromScript(heard(said), [said]).words)).toBe(said);
  });
  it("an accent written as a separate mark is the same letter", () => {
    const { words, strangers } = spellFromScript(heard("cafe\u0301 time"), ["Caf\u00e9 time"]);
    expect(texts(words)).toBe("Caf\u00e9 time");
    expect(strangers).toEqual([]);
  });
});
