import { describe, it, expect } from "vitest";
import { voiceSpeakers, fitVoices, speakerVoicesText, SEEDANCE_MAX_AUDIO } from "../voices";
import type { PlacedLine, StoredLine } from "../types";

const lines: StoredLine[] = [
  { id: "L1", castId: "ramya", speaker: "Ramya", narrator: false, text: "Hi", delivery: "", language: "" },
  { id: "L2", castId: "ram", speaker: "Ram", narrator: false, text: "Hello", delivery: "", language: "" },
  { id: "L3", castId: null, speaker: "narrator", narrator: true, text: "Sale", delivery: "", language: "" },
];
const say = (lineId: string, onScreen = true): PlacedLine => ({ lineId, to: "nobody", onScreen, delivery: "", gesture: "", listeners: [] });

describe("voiceSpeakers (D688)", () => {
  it("is each on-camera speaker, in the order of their first line", () => {
    expect(voiceSpeakers({ lines, beats: [{ people: ["ram", "ramya"], speech: [say("L2"), say("L1")] }, { people: ["ramya"], speech: [say("L1")] }] }))
      .toEqual(["ram", "ramya"]);
  });
  it("sends no voice for a line heard over a silent shot, or by a speaker in the picture", () => {
    expect(voiceSpeakers({ lines, beats: [{ people: ["ram"], speech: [say("L1", false)] }] })).toEqual([]);
    expect(voiceSpeakers({ lines, beats: [{ people: null, speech: [say("L1", false)] }] })).toEqual([]);
    expect(voiceSpeakers({ lines, beats: [{ people: ["ramya", "ram"], speech: [say("L1"), say("L2", false)] }] })).toEqual(["ramya"]);
  });
  it("sends a named speaker's voice over an empty shot, and never one for a narrator", () => {
    expect(voiceSpeakers({ lines, beats: [{ people: [], speech: [say("L2", false), say("L3", false)] }] })).toEqual(["ram"]);
  });
  it("is empty for a plan without lines", () => {
    expect(voiceSpeakers({ beats: [{ people: ["ramya"], speech: [say("L1")] }] })).toEqual([]);
  });
});

describe("fitVoices", () => {
  it("keeps references within 30 s in all, skipping one that does not fit", () => {
    expect(fitVoices([{ castId: "a", seconds: 20 }, { castId: "b", seconds: 15 }, { castId: "c", seconds: 8 }]).map((v) => v.castId)).toEqual(["a", "c"]);
  });
  it("keeps at most ten", () => {
    expect(fitVoices(Array.from({ length: 12 }, (_, i) => ({ castId: String(i), seconds: 1 })))).toHaveLength(SEEDANCE_MAX_AUDIO);
  });
});

describe("speakerVoicesText", () => {
  it("binds each reference to its speaker by number", () => {
    expect(speakerVoicesText(["Ramya", "Ram"])).toBe(
      "Reference only the voice timbre in each audio, not its music or sound effects. @Audio 1 is Ramya's voice. @Audio 2 is Ram's voice.",
    );
  });
});
