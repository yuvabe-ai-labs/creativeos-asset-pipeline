import { describe, it, expect } from "vitest";
import { scriptAddressees, scriptLineLabels } from "../said-to";

const vo = "Rohan (to Kuber): Bro, your face is shining. Kuber (to Rohan): It's two o'clock. Shloka (to camera): The Only Fix. Meena (voice, off-screen): Every border by hand.";

describe("scriptLineLabels (D691)", () => {
  it("reads each label's speaker, who it is said to, off-screen and words", () => {
    expect(scriptLineLabels(vo)).toEqual([
      { speaker: "Rohan", to: "Kuber", offScreen: false, words: "Bro, your face is shining." },
      { speaker: "Kuber", to: "Rohan", offScreen: false, words: "It's two o'clock." },
      { speaker: "Shloka", to: "camera", offScreen: false, words: "The Only Fix." },
      { speaker: "Meena", to: null, offScreen: true, words: "Every border by hand." },
    ]);
  });
  it("keeps a name said inside a line as words, and gives nothing for a cell without labels", () => {
    expect(scriptLineLabels("Shloka (to Aditya): A tissue won't fix it. Kuber, catch.")[0].words).toBe("A tissue won't fix it. Kuber, catch.");
    expect(scriptLineLabels("Just words.")).toEqual([]);
  });
});

describe("scriptAddressees (D691)", () => {
  const cast = [{ id: "rohan", name: "Rohan" }, { id: "kuber", name: "Kuber", aliases: ["Kuber (blazer)"] }, { id: "shloka", name: "Shloka" }];
  it("joins labels to lines by their words, in order, to a cast id or the camera", () => {
    const lines = [{ id: "L1", text: "Bro, your face is shining." }, { id: "L2", text: "It's two o'clock." }, { id: "L3", text: "The Only Fix." }, { id: "L4", text: "Every border by hand." }];
    expect(scriptAddressees(lines, scriptLineLabels(vo), cast)).toEqual({ L1: "kuber", L2: "rohan", L3: "camera" });
  });
  it("gives nothing for a line whose label names nobody in the cast, or whose words differ", () => {
    expect(scriptAddressees([{ id: "L1", text: "Hello." }], scriptLineLabels("Rohan (to Priya): Hello."), cast)).toEqual({});
    expect(scriptAddressees([{ id: "L1", text: "Changed words." }], scriptLineLabels(vo), cast)).toEqual({});
  });
});

describe("scriptLineLabels on a shot of five lines (Reel 10)", () => {
  it("never takes the sentence before a label for the speaker's name", () => {
    const s2 = "Kuber (to Shloka): One wash? That's all? Shloka (to Kuber): One wash. Matte till evening. Rohan (to Aditya): Now he actually looks like he slept. Aditya (to Shloka): Okay. Where do I get one? Shloka (to camera): The Only Fix.";
    expect(scriptLineLabels(s2).map((l) => `${l.speaker}>${l.to}`)).toEqual(["Kuber>Shloka", "Shloka>Kuber", "Rohan>Aditya", "Aditya>Shloka", "Shloka>camera"]);
  });
});
