import { describe, it, expect } from "vitest";
import { toShot } from "../copilot/draft";
import { printScript, voSpeakerOf } from "../print";
import { normalizeParsedLines } from "@/lib/nodes/normalize-beats";
import { reel01Doc } from "../visualise/__tests__/fixtures";
import type { ShotFields } from "../copilot/output";

// D642 — who says each line is decided when the script is written, and travels to the canvas.
const f = (o: Partial<ShotFields> = {}): ShotFields => ({
  beat: "HOOK", lengthSeconds: 5, visual: "v", vo: "Hello there.", onScreenText: "", onScreen: [], voSpeaker: "", products: [], location: "", ...o,
});
const cast = (ref: string) => (["lead", "Lead"].includes(ref) ? "lead" : null);

describe("who says each line (D642)", () => {
  it("keeps the copilot's speaker by key or name, the narrator as narrator, and nothing for an unknown or a silent shot", () => {
    expect(toShot("s1", f({ voSpeaker: "Lead" }), cast).voSpeaker).toBe("lead");
    expect(toShot("s1", f({ voSpeaker: "narrator" }), cast).voSpeaker).toBe("narrator");
    expect(toShot("s1", f({ voSpeaker: "ghost" }), cast).voSpeaker).toBeUndefined();
    expect(toShot("s1", f({ vo: "", voSpeaker: "Lead" }), cast).voSpeaker).toBeUndefined();
  });

  it("prints each line for the canvas with its speaker on camera or off-screen, from who is in the shot", () => {
    const doc = reel01Doc();
    const lead = doc.cast.find((c) => c.isLead)!;
    const shots = doc.shots.slice(0, 3).map((s, i) => ({
      ...s, vo: `Line ${i + 1}.`, onScreen: i === 0 ? [lead.id] : [],
      voSpeaker: i < 2 ? lead.id : "narrator",
    }));
    const printed = printScript({ ...doc, shots }, { speakers: true });
    expect(printed).toContain(`${lead.name} (to camera): Line 1.`);
    expect(printed).toContain(`${lead.name} (voice, off-screen): Line 2.`);
    expect(printed).toContain("Narrator: Line 3.");
    expect(printScript({ ...doc, shots })).not.toContain("(to camera)");
  });

  it("gives an unset line to the only person in a one-person cast", () => {
    const doc = reel01Doc();
    const one = { ...doc, cast: [{ ...doc.cast[0], isLead: true }] };
    expect(voSpeakerOf(one, { ...one.shots[0], voSpeaker: undefined })).toBe(one.cast[0].id);
    expect(voSpeakerOf(doc, { ...doc.shots[0], voSpeaker: undefined })).toBeNull();
  });

  it("keeps a parsed named off-screen voice as that person, decided by the script", () => {
    expect(normalizeParsedLines([
      { text: "a", speaker: "James", offScreen: true, delivery: "", language: "" },
      { text: "b", speaker: "James", offScreen: false, delivery: "", language: "" },
      { text: "c", speaker: "narrator", offScreen: true, delivery: "", language: "" },
    ])).toEqual([
      { text: "a", speaker: "James", offScreen: true, placed: true, delivery: "", language: "" },
      { text: "b", speaker: "James", delivery: "", language: "" },
      { text: "c", speaker: "narrator", delivery: "", language: "" },
    ]);
  });
});
