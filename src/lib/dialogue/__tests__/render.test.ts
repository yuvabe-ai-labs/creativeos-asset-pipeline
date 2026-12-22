import { describe, it, expect } from "vitest";
import { shotSpeech, isSilentShotPrompt, SILENT_SHOT_OPENING } from "../render";
import type { PlacedLine, StoredLine, StoredPerson } from "../types";

const people: StoredPerson[] = [
  { castId: "ramya", handle: "ramya", name: "Ramya", refId: "n1", look: "the woman in the pink kurta", voice: "woman, 30s, Tamil accent" },
  { castId: "ram", handle: "ram", name: "Ram", refId: "n2", look: "the man in the navy t-shirt", voice: "man, 30s, Tamil accent" },
];
const lines: StoredLine[] = [
  { id: "L1", castId: "ramya", speaker: "Ramya", narrator: false, text: "This one is apt!", delivery: "", language: "" },
  { id: "L2", castId: null, speaker: "narrator", narrator: true, text: "Madras Sarees.", delivery: "", language: "" },
  { id: "L3", castId: "ram", speaker: "Ram", narrator: false, text: "Really?", delivery: "", language: "Tamil" },
];
const entry = (lineId: string, over: Partial<PlacedLine> = {}): PlacedLine =>
  ({ lineId, to: "nobody", onScreen: true, delivery: "", gesture: "", listeners: [], runsInto: null, ...over });

describe("shotSpeech (D686, D687)", () => {
  it("writes an on-camera line in the tested form, with picture, look, voice, listener and closed mouths", () => {
    const text = shotSpeech({
      beat: { cutId: "c1", people: ["ramya", "ram"], speech: [entry("L1", { to: "ram", delivery: "warm and quick", gesture: "open palm on 'apt'", listeners: [{ who: "ram", does: "turns to her" }] })] },
      prevBeat: null, lines, people,
    });
    expect(text).toBe(
      "Ramya (@[Ramya](n1), the woman in the pink kurta; voice: woman, 30s, Tamil accent) says on camera to Ram (@[Ram](n2), the man in the navy t-shirt), warm and quick: \"This one is apt!\" " +
      "Only Ramya's lips move. Ramya's gesture: open palm on 'apt'. Ram listens: turns to her, mouth closed.",
    );
  });

  it("runs a capitalised delivery on in lower case, and drops a voice's closing full stop", () => {
    const loud = people.map((p) => ({ ...p, voice: `${p.voice}.` }));
    const text = shotSpeech({ beat: { cutId: "c1", people: ["ram"], speech: [entry("L3", { onScreen: false, delivery: "Warm and personal" })] }, prevBeat: null, lines, people: loud });
    expect(text).toContain(", warm and personal in Tamil:");
    expect(text).not.toMatch(/\.\)/);
    const caps = shotSpeech({ beat: { cutId: "c1", people: ["ramya"], speech: [entry("L1", { delivery: "ASMR whisper" })] }, prevBeat: null, lines, people });
    expect(caps).toContain(", ASMR whisper:");
  });

  it("speaks to someone out of frame without bringing their picture into the shot", () => {
    const text = shotSpeech({ beat: { cutId: "c1", people: ["ramya"], speech: [entry("L1", { to: "ram" })] }, prevBeat: null, lines, people });
    expect(text).toContain("says on camera to Ram, who is out of frame:");
    expect(text).not.toContain("@[Ram]");
  });

  it("names a voice reference instead of describing the voice when one is sent", () => {
    const text = shotSpeech({ beat: { cutId: "c1", people: ["ramya"], speech: [entry("L1", { to: "camera" })] }, prevBeat: null, lines, people, voiceRefs: { ramya: 1 } });
    expect(text).toBe("Ramya (@[Ramya](n1), the woman in the pink kurta) says on camera straight to the camera, in the voice of @Audio 1: \"This one is apt!\" Only Ramya's lips move.");
  });

  it("closes the mouth of everyone else on screen who is not listed as a listener", () => {
    const text = shotSpeech({ beat: { cutId: "c1", people: ["ramya", "ram"], speech: [entry("L1", { to: "camera" })] }, prevBeat: null, lines, people });
    expect(text).toContain("Ram (@[Ram](n2), the man in the navy t-shirt) stays silent, mouth closed.");
  });

  it("sends a line heard over a shot with people in it as a silent shot, with no name or reference on the voice", () => {
    const text = shotSpeech({ beat: { cutId: "c1", people: ["ram"], speech: [entry("L3", { onScreen: false })] }, prevBeat: null, lines, people, voiceRefs: { ram: 2 } });
    expect(text.startsWith(`${SILENT_SHOT_OPENING} nobody in the picture talks, and nobody mouths, whispers or lip-syncs any word.`)).toBe(true);
    expect(text).toContain("From the first frame to the last, everyone on screen keeps their lips closed and their jaw still.");
    expect(text).toContain("The first second has no voice.");
    expect(text).toContain('Then an unseen voice (man, 30s, Tamil accent), not anyone in the picture, reads in Tamil: "Really?"');
    expect(text).not.toMatch(/\bRam\b \(/);
    expect(text).not.toContain("@Audio");
    expect(isSilentShotPrompt(text)).toBe(true);
  });

  it("treats a shot whose people the script does not give as possibly peopled", () => {
    expect(shotSpeech({ beat: { cutId: "c1", people: null, speech: [entry("L2", { onScreen: false })] }, prevBeat: null, lines, people }))
      .toContain(SILENT_SHOT_OPENING);
  });

  it("sends a narrator line over an empty shot as voiceover, and a named speaker's voice with its reference", () => {
    expect(shotSpeech({ beat: { cutId: "c1", people: [], speech: [entry("L2", { onScreen: false })] }, prevBeat: null, lines, people }))
      .toBe('Voiceover, off-screen: "Madras Sarees." Nobody on screen speaks.');
    expect(shotSpeech({ beat: { cutId: "c1", people: [], speech: [entry("L1", { onScreen: false })] }, prevBeat: null, lines, people, voiceRefs: { ramya: 1 } }))
      .toBe('Ramya\'s voice, off-screen in the voice of @Audio 1: "This one is apt!" Nobody on screen speaks.');
  });

  it("in a shot with an on-camera line, hears another line unnamed when its speaker is in the picture", () => {
    const text = shotSpeech({ beat: { cutId: "c1", people: ["ramya", "ram"], speech: [entry("L1", { to: "ram" }), entry("L3", { onScreen: false })] }, prevBeat: null, lines, people });
    expect(text).toContain('An unseen voice (man, 30s, Tamil accent), not anyone in the picture, reads in Tamil: "Really?" Nobody on screen mouths it.');
    expect(text).not.toContain(SILENT_SHOT_OPENING);
  });

  it("says a line from the shot before goes on, and names a person with picture and look once per shot", () => {
    expect(shotSpeech({ beat: { cutId: "c2", people: ["ramya"], speech: [] }, prevBeat: { cutId: "c1", speech: [entry("L1", { runsInto: "c2" })] }, lines, people }))
      .toBe("The last line goes on over this shot, heard and not seen: nobody on screen speaks or moves their lips.");
    const text = shotSpeech({ beat: { cutId: "c1", people: ["ramya", "ram"], speech: [entry("L1", { to: "ram" }), entry("L3", { to: "ramya" })] }, prevBeat: null, lines, people });
    expect(text.match(/@\[Ram\]\(n2\)/g)).toHaveLength(1);
    expect(text).toContain('Ram (voice: man, 30s, Tamil accent) says on camera to Ramya in Tamil: "Really?" Only Ram\'s lips move.');
  });

  it("says nothing for a shot with no lines", () => {
    expect(shotSpeech({ beat: { cutId: "c1", people: ["ramya"] }, prevBeat: null, lines, people })).toBe("");
  });
});

describe("shotSpeech, short form (D687)", () => {
  it("says the silent shot in fewer words, still with the closed lips and the quiet first second", () => {
    const text = shotSpeech({ beat: { cutId: "c1", people: ["ram"], speech: [entry("L2", { onScreen: false })] }, prevBeat: null, lines, people, short: true });
    expect(text).toBe(
      "Silent shot: nobody on screen talks or mouths words; lips and jaw stay closed throughout. The voice is laid over the picture and nobody reacts to it. No voice in the first second. " +
      'Then an unseen voice, not anyone in the picture, reads: "Madras Sarees."',
    );
    expect(isSilentShotPrompt(text)).toBe(true);
  });
  it("names the person spoken to with their picture only", () => {
    const text = shotSpeech({ beat: { cutId: "c1", people: ["ramya", "ram"], speech: [entry("L1", { to: "ram", listeners: [{ who: "ram", does: "nods" }] })] }, prevBeat: null, lines, people, short: true });
    expect(text).toContain("says on camera to Ram (@[Ram](n2)):");
    expect(text).toContain("Ram listens: nods, mouth closed.");
    expect(text).not.toContain("navy t-shirt");
  });
  it("closes everyone else's mouth in one sentence", () => {
    const text = shotSpeech({ beat: { cutId: "c1", people: ["ramya", "ram"], speech: [entry("L1", { to: "camera" })] }, prevBeat: null, lines, people, short: true });
    expect(text.endsWith("Only Ramya's lips move. Everyone else stays silent, mouth closed.")).toBe(true);
  });
});
