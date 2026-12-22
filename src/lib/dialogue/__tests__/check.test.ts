import { describe, it, expect } from "vitest";
import { checkSpeech, fixSpeech, speechRetryFeedback, type SpeechArgs } from "../check";
import type { DialogueLine, DialoguePerson } from "../lines";

const line = (id: string, castId: string | null, seconds = 2, speaker?: string): DialogueLine =>
  ({ id, text: "words", castId, speaker: speaker ?? castId ?? "narrator", saidBy: speaker ?? castId ?? "narrator", narrator: castId === null && !speaker, delivery: "", language: "", seconds });
const people: DialoguePerson[] = [
  { castId: "ramya", name: "Ramya", handle: "ramya", refId: "n1", look: "", voice: "", isLead: true },
  { castId: "ram", name: "Ram", handle: "ram", refId: "n2", look: "", voice: "", isLead: false },
];
const say = (lineId: string, over: object = {}) => ({ lineId, to: "nobody", onScreen: true, delivery: "", gesture: "", listeners: [], ...over });
const cuts = [{ id: "c1", seconds: 5 }, { id: "c2", seconds: 5 }];
const base: Omit<SpeechArgs, "beats"> = {
  lines: [line("L1", "ramya", 2, "Ramya"), line("L2", "ram", 2, "Ram")], people, cuts,
  onScreen: { c1: ["ramya", "ram"], c2: ["ram"] },
};
const messages = (a: SpeechArgs) => checkSpeech(a).map((p) => p.message);

describe("checkSpeech (D686)", () => {
  it("passes a clean placement", () => {
    expect(checkSpeech({ ...base, beats: [
      { cutId: "c1", speech: [say("L1", { to: "ram", listeners: [{ who: "ram", does: "listens" }] })] },
      { cutId: "c2", speech: [say("L2")] },
    ] })).toEqual([]);
  });

  it("finds a missing line, a repeat and lines out of order", () => {
    expect(messages({ ...base, beats: [{ cutId: "c1", speech: [say("L1")] }, { cutId: "c2", speech: [] }] }))
      .toEqual(["L2 is not placed in any shot."]);
    expect(messages({ ...base, beats: [{ cutId: "c1", speech: [say("L1"), say("L2")] }, { cutId: "c2", speech: [say("L2")] }] }))
      .toContain("L2 is placed more than once.");
    expect(messages({ ...base, beats: [{ cutId: "c1", speech: [say("L2", { onScreen: false })] }, { cutId: "c2", speech: [say("L1", { onScreen: false })] }] }))
      .toEqual(["L1 comes before L2 in the script, so it cannot be placed after it."]);
  });

  it("finds an on-camera line whose speaker is not on screen or has no picture, a narrator on camera, and bad listeners", () => {
    expect(messages({ ...base, onScreen: { c1: ["ram"], c2: ["ram"] }, beats: [{ cutId: "c1", speech: [say("L1")] }, { cutId: "c2", speech: [say("L2")] }] }))
      .toEqual(["L1 is on camera, but Ramya is not on screen in shot 1."]);
    expect(messages({ ...base, lines: [line("L1", null), line("L2", null, 2, "Shopkeeper")], beats: [{ cutId: "c1", speech: [say("L1"), say("L2")] }, { cutId: "c2", speech: [] }] }))
      .toEqual(["L1 is a narrator line, so it is never on camera.", "L2 is on camera, but Shopkeeper has no picture in this clip."]);
    expect(messages({ ...base, beats: [
      { cutId: "c1", speech: [say("L1", { listeners: [{ who: "ramya", does: "nods" }] })] },
      { cutId: "c2", speech: [say("L2", { listeners: [{ who: "ramya", does: "nods" }] })] },
    ] })).toEqual(["L1's speaker cannot also be its listener.", "Ramya listens to L2 but is not on screen in shot 2."]);
  });

  it("trusts an on-camera line when the script does not say who is on screen", () => {
    expect(checkSpeech({ ...base, onScreen: { c1: null, c2: null }, beats: [{ cutId: "c1", speech: [say("L1")] }, { cutId: "c2", speech: [say("L2")] }] })).toEqual([]);
  });
});

describe("fixSpeech (D686)", () => {
  it("places a missing line off-screen after the line before it, and says so", () => {
    const { beats, notes } = fixSpeech({ ...base, beats: [{ cutId: "c1", speech: [say("L1")] }, { cutId: "c2", speech: [] }] });
    expect(beats[0].speech.map((s) => s.lineId)).toEqual(["L1", "L2"]);
    expect(beats[0].speech[1]).toMatchObject({ onScreen: false, to: "nobody", listeners: [] });
    expect(notes).toEqual(["L2 was not placed by the writer: it is said off-screen in shot 1. Check it."]);
  });

  it("puts lines back in script order, inside a shot and across shots", () => {
    const inShot = fixSpeech({ ...base, beats: [{ cutId: "c1", speech: [say("L2", { onScreen: false }), say("L1")] }, { cutId: "c2", speech: [] }] });
    expect(inShot.beats[0].speech.map((s) => s.lineId)).toEqual(["L1", "L2"]);
    const across = fixSpeech({ ...base, beats: [{ cutId: "c1", speech: [say("L2", { onScreen: false })] }, { cutId: "c2", speech: [say("L1", { onScreen: false })] }] });
    expect(across.beats.map((b) => b.speech.map((s) => s.lineId))).toEqual([[], ["L1", "L2"]]);
    expect(across.notes).toContain("L2 was placed after a later line: it is moved to shot 2.");
  });

  it("keeps the first of a repeated line", () => {
    const { beats } = fixSpeech({ ...base, beats: [{ cutId: "c1", speech: [say("L1"), say("L2", { delivery: "first" })] }, { cutId: "c2", speech: [say("L2", { delivery: "second" })] }] });
    expect(beats[0].speech[1].delivery).toBe("first");
    expect(beats[1].speech).toEqual([]);
  });

  it("turns an impossible on-camera line off-screen, drops bad listeners and a line said to its own speaker", () => {
    const { beats, notes } = fixSpeech({ ...base, onScreen: { c1: ["ram"], c2: ["ram"] }, beats: [
      { cutId: "c1", speech: [say("L1", { to: "ramya", listeners: [{ who: "ramya", does: "nods" }, { who: "ram", does: "smiles" }] })] },
      { cutId: "c2", speech: [say("L2")] },
    ] });
    expect(beats[0].speech[0]).toMatchObject({ onScreen: false, to: "nobody", listeners: [{ who: "ram", does: "smiles" }] });
    expect(notes).toEqual(["Ramya is not on screen in shot 1, so L1 is said off-screen."]);
  });

  it("runs a line into the next shot when its shot is too short, and notes a clip too short for its lines", () => {
    // 3 + 3 s of words and 1.5 s to start and finish: 7.5 s, over a 5 s shot.
    const long = { ...base, lines: [line("L1", "ramya", 3, "Ramya"), line("L2", "ram", 3, "Ram")] };
    const ran = fixSpeech({ ...long, beats: [{ cutId: "c1", speech: [say("L1"), say("L2", { onScreen: false })] }, { cutId: "c2", speech: [] }] });
    expect(ran.beats[0].speech[1].runsInto).toBe("c2");
    expect(ran.notes).toEqual([]);
    const short = fixSpeech({ ...long, cuts: [{ id: "c1", seconds: 3 }, { id: "c2", seconds: 3 }],
      beats: [{ cutId: "c1", speech: [say("L1"), say("L2", { onScreen: false })] }, { cutId: "c2", speech: [] }] });
    expect(short.notes).toEqual(["Shot 1's lines need about 8 s; the shot is 3 s. Lengthen it or move a line."]);
    // 1.5 + 1.5 s and the 1.5 s lead fit a 5 s shot.
    expect(fixSpeech({ ...base, lines: [line("L1", "ramya", 1.5, "Ramya"), line("L2", "ram", 1.5, "Ram")], beats: [{ cutId: "c1", speech: [say("L1"), say("L2", { onScreen: false })] }, { cutId: "c2", speech: [] }] }).beats[0].speech[1].runsInto).toBeNull();
  });

  it("leaves a clean placement as it was", () => {
    const beats = [{ cutId: "c1", speech: [say("L1", { to: "ram" })] }, { cutId: "c2", speech: [say("L2")] }];
    const fixed = fixSpeech({ ...base, beats });
    expect(fixed.notes).toEqual([]);
    expect(fixed.beats).toEqual([{ cutId: "c1", speech: [{ ...say("L1", { to: "ram" }), runsInto: null }] }, { cutId: "c2", speech: [{ ...say("L2"), runsInto: null }] }]);
  });
});

describe("speechRetryFeedback", () => {
  it("lists each problem by shot for the writer", () => {
    const text = speechRetryFeedback([
      { cutId: "c2", lineId: "L1", message: "L1 is a narrator line, so it is never on camera." },
      { cutId: null, lineId: "L2", message: "L2 is not placed in any shot." },
    ], ["c1", "c2"]);
    expect(text).toContain("- Shot 2: L1 is a narrator line, so it is never on camera.");
    expect(text).toContain("- L2 is not placed in any shot.");
  });
});

describe("fixSpeech keeps who the script says a line is said to (D691)", () => {
  const scripted: Omit<SpeechArgs, "beats"> = {
    ...base,
    lines: [{ ...line("L1", "ramya", 2, "Ramya"), to: "camera" }, { ...line("L2", "ram", 2, "Ram"), to: "ramya" }],
    onScreen: { c1: ["ramya", "ram"], c2: ["ramya", "ram"] },
  };
  it("replaces the writer's choice with the script's, on camera", () => {
    const { beats } = fixSpeech({ ...scripted, beats: [{ cutId: "c1", speech: [say("L1", { to: "ram" })] }, { cutId: "c2", speech: [say("L2", { to: "camera" })] }] });
    expect(beats[0].speech[0].to).toBe("camera");
    expect(beats[1].speech[0].to).toBe("ramya");
  });
  it("leaves an off-screen line and a line with no scripted addressee as the writer placed them", () => {
    const { beats } = fixSpeech({ ...scripted, lines: [line("L1", "ramya", 2, "Ramya"), { ...line("L2", "ram", 2, "Ram"), to: "ramya" }],
      beats: [{ cutId: "c1", speech: [say("L1", { to: "ram" })] }, { cutId: "c2", speech: [say("L2", { to: "nobody", onScreen: false })] }] });
    expect(beats[0].speech[0].to).toBe("ram");
    expect(beats[1].speech[0].to).toBe("nobody");
  });
});
