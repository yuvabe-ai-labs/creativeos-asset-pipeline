import { describe, it, expect } from "vitest";
import { dialogueLines, castBlock, linesBlock, sameLookNotes, type DialoguePerson } from "../lines";

const cast = [{ id: "ramya", name: "Ramya" }, { id: "ram", name: "Ram Kumar", aliases: ["Ram K"] }];

describe("dialogueLines (D687)", () => {
  it("numbers the lines in order and joins each speaker to the cast by id, then by exact name", () => {
    const { lines, unlinked } = dialogueLines([
      { text: "Hi!", speaker: "Ramya", delivery: "warm", language: "en" },
      { text: "Hello.", speaker: "someone", castId: "ram" },
      { text: "Madras Sarees.", speaker: "narrator" },
      { text: "Oh?", speaker: "ram kumar" },
      { text: "Yes.", speaker: "Ram K (lead)" },
    ], cast);
    expect(lines.map((l) => [l.id, l.castId, l.narrator])).toEqual([
      ["L1", "ramya", false], ["L2", "ram", false], ["L3", null, true], ["L4", "ram", false], ["L5", "ram", false],
    ]);
    expect(lines[0]).toMatchObject({ speaker: "Ramya", delivery: "warm", text: "Hi!", language: "en" });
    expect(lines[1].speaker).toBe("Ram Kumar");
    expect(lines[0].seconds).toBe(0.4);
    expect(lines[2].seconds).toBe(0.8);
    expect(unlinked).toEqual([]);
  });
  it("leaves a name the cast does not have unlinked, and says so once", () => {
    const { lines, unlinked } = dialogueLines([{ text: "Hey", speaker: "Shopkeeper" }, { text: "Bye", speaker: "Shopkeeper" }], cast);
    expect(lines[0]).toMatchObject({ castId: null, narrator: false, speaker: "Shopkeeper" });
    expect(unlinked).toEqual(["Shopkeeper"]);
  });
  it("follows a changed speaker over an old cast id, and keeps the id when the name is ambiguous", () => {
    const { lines } = dialogueLines([
      { text: "Hi!", speaker: "Ramya", castId: "ram" },
      { text: "Hey", speaker: "Priya", castId: "b" },
    ], [...cast, { id: "a", name: "Priya" }, { id: "b", name: "Priya" }]);
    expect(lines.map((l) => l.castId)).toEqual(["ramya", "b"]);
    expect(lines.map((l) => l.saidBy)).toEqual(["Ramya", "Priya"]);
  });
  it("never joins a name two cast members share", () => {
    const { lines } = dialogueLines([{ text: "Hey", speaker: "Priya" }], [{ id: "a", name: "Priya" }, { id: "b", name: "priya" }]);
    expect(lines[0].castId).toBeNull();
  });
  it("skips empty lines and reads no lines as none", () => {
    expect(dialogueLines([{ text: "  ", speaker: "Ramya" }], cast).lines).toEqual([]);
    expect(dialogueLines(undefined, cast).lines).toEqual([]);
  });
});

const people: DialoguePerson[] = [
  { castId: "ramya", name: "Ramya", handle: "ramya", refId: "n-ramya", look: "pink kurta", voice: "woman, 30s", isLead: true },
  { castId: "ram", name: "Ram Kumar", handle: "ram-kumar", refId: "n-ram", look: "", voice: "", isLead: false },
];

describe("the writer's blocks", () => {
  it("lists the people with their handles and looks", () => {
    expect(castBlock(people)).toBe(
      "People in this clip. Only these may speak, be spoken to or listen:\n" +
      "  @ramya: Ramya, pink kurta\n  @ram-kumar: Ram Kumar",
    );
    expect(castBlock([])).toBe("");
  });
  it("lists the lines by id, with the speaker's handle when they are in the clip", () => {
    const { lines } = dialogueLines([
      { text: "Hi!", speaker: "Ramya", delivery: "warm" }, { text: "Sale today.", speaker: "narrator" }, { text: "Yes", speaker: "Shopkeeper" },
    ], cast);
    const block = linesBlock(lines, people);
    expect(block).toContain('L1 · @ramya · "Hi!" (warm) · about 0.4 s');
    expect(block).toContain('L2 · narrator, never on screen · "Sale today."');
    expect(block).toContain('L3 · Shopkeeper, not in this clip\'s pictures · "Yes"');
    expect(linesBlock([], people)).toBe("");
  });
});

describe("sameLookNotes (D687 §10)", () => {
  const p = (castId: string, look: string): DialoguePerson => ({ castId, name: castId, handle: castId, refId: "", look, voice: "", isLead: false });
  it("notes two people whose looks read the same, and not an empty look", () => {
    expect(sameLookNotes([p("A", "Woman, 30s, red saree"), p("B", "woman, 30s,  red saree"), p("C", "")])).toEqual([
      'A and B have the same look ("Woman, 30s, red saree"). Change one on the script\'s cast card so the video can tell them apart.',
    ]);
    expect(sameLookNotes([p("A", ""), p("B", "")])).toEqual([]);
  });
});
