import { describe, it, expect } from "vitest";
import { beatLineRows, canBeOnCamera, lineShots, lineTargets, moveLine, NARRATOR, retimeNotes, setLineChoice, setLineSpeaker, setLineWords } from "../edit";
import { planLinesStale } from "@/lib/nodes/multishot-plan";
import { planIsDirty, type MultishotPlan } from "@/lib/nodes/multishot-plan";
import type { PlacedLine } from "../types";

const say = (lineId: string, over: Partial<PlacedLine> = {}): PlacedLine =>
  ({ lineId, to: "camera", onScreen: true, delivery: "", gesture: "", listeners: [], runsInto: null, ...over });
const plan: MultishotPlan = {
  version: 1, look: "",
  lines: [
    { id: "L1", castId: "ramya", speaker: "Ramya", narrator: false, text: "Hi!", delivery: "", language: "" },
    { id: "L2", castId: "ram", speaker: "Ram", narrator: false, text: "Hello.", delivery: "", language: "" },
    { id: "L3", castId: null, speaker: "narrator", narrator: true, text: "Sale.", delivery: "", language: "" },
  ],
  people: [
    { castId: "ramya", handle: "ramya", name: "Ramya", refId: "n1", look: "", voice: "" },
    { castId: "ram", handle: "ram", name: "Ram", refId: "n2", look: "", voice: "" },
  ],
  beats: [
    { cutId: "c1", text: "", people: ["ramya"], speech: [say("L1", { runsInto: "c2" })] },
    { cutId: "c2", text: "", people: ["ramya", "ram"], speech: [] },
    { cutId: "c3", text: "", people: ["ram"], speech: [say("L2")] },
    { cutId: "c4", text: "", people: [], speech: [say("L3", { to: "nobody", onScreen: false })] },
  ],
};

describe("changing a placed line by hand (D687 §8)", () => {
  it("offers the shots that keep the script's order", () => {
    expect(lineShots(plan, "L1")).toEqual(["c1", "c2", "c3"]);
    expect(lineShots(plan, "L2")).toEqual(["c1", "c2", "c3", "c4"]);
    expect(lineShots(plan, "L3")).toEqual(["c3", "c4"]);
  });

  it("offers the camera, nobody and everyone in the clip but the speaker", () => {
    expect(lineTargets(plan, "L1").map((t) => t.value)).toEqual(["camera", "nobody", "ram"]);
    expect(lineTargets(plan, "L3").map((t) => t.value)).toEqual(["camera", "nobody", "ramya", "ram"]);
  });

  it("knows when a line can be seen said", () => {
    expect(canBeOnCamera(plan, "L2", "c2")).toBe(true);
    expect(canBeOnCamera(plan, "L2", "c1")).toBe(false);
    expect(canBeOnCamera(plan, "L3", "c4")).toBe(false);
  });

  it("changes one line's choices, and keeps a line off-screen where it cannot be seen", () => {
    const next = setLineChoice(plan, "L1", { to: "nobody", delivery: "softly" });
    expect(next.beats[0].speech![0]).toMatchObject({ to: "nobody", delivery: "softly", onScreen: true });
    expect(next.beats[2]).toBe(plan.beats[2]);
    expect(setLineChoice(plan, "L3", { onScreen: true }).beats[3].speech![0].onScreen).toBe(false);
    expect(planIsDirty(plan, next)).toBe(true);
    expect(planIsDirty(plan, setLineChoice(plan, "L1", {}))).toBe(false);
    expect(setLineChoice(plan, "L1", { to: undefined, delivery: "slow" }).beats[0].speech![0].to).toBe("camera");
  });

  it("moves a line to another shot in order, clears its run-on, and stops a run-on into a shot that now has lines", () => {
    const next = moveLine(plan, "L2", "c2");
    expect(next.beats[1].speech!.map((s) => s.lineId)).toEqual(["L2"]);
    expect(next.beats[2].speech).toEqual([]);
    expect(next.beats[0].speech![0].runsInto).toBeNull();
    const back = moveLine(plan, "L2", "c1");
    expect(back.beats[0].speech!.map((s) => s.lineId)).toEqual(["L1", "L2"]);
    expect(back.beats[0].speech![1].onScreen).toBe(false);
  });

  it("refuses a move that breaks the order", () => {
    expect(moveLine(plan, "L3", "c1")).toBe(plan);
    expect(moveLine(plan, "L1", "c4")).toBe(plan);
  });

  it("lists each shot's lines with what their pickers offer", () => {
    const rows = beatLineRows(plan);
    expect(rows.get("c2")).toEqual([]);
    expect(rows.get("c1")![0]).toMatchObject({ lineId: "L1", speaker: "Ramya", onScreen: true, canBeOnCamera: true, runsOn: true });
    expect(rows.get("c1")![0].shots.map((s) => s.label)).toEqual(["Shot 1", "Shot 2", "Shot 3"]);
    expect(rows.get("c4")![0]).toMatchObject({ narrator: true, canBeOnCamera: false });
    expect(beatLineRows({ ...plan, lines: undefined }).size).toBe(0);
  });
});

describe("timing notes after a line moves (D687 §8)", () => {
  const long = "This border is finished by hand by our weavers in Kanchipuram every single morning.";
  const timed: MultishotPlan = {
    ...plan,
    lines: [
      { id: "L1", castId: "ramya", speaker: "Ramya", narrator: false, text: long, delivery: "", language: "" },
      { id: "L2", castId: "ram", speaker: "Ram", narrator: false, text: "Yes.", delivery: "", language: "" },
    ],
    beats: [
      { cutId: "c1", text: "", people: ["ramya", "ram"], speech: [] },
      { cutId: "c2", text: "", people: ["ramya", "ram"], speech: [say("L1"), say("L2")] },
    ],
    writerNotes: ["Shot 2's lines need about 8 s; the shot is 4 s. Lengthen it or move a line.", "Kept note."],
  };
  const secs = new Map([["c1", 8], ["c2", 4]]);

  it("drops a timing note the move answered and keeps the writer's other notes", () => {
    const moved = retimeNotes(moveLine(timed, "L1", "c1"), secs);
    expect(moved.writerNotes).toEqual(["Kept note."]);
  });

  it("says so again where the lines still do not fit", () => {
    const short = retimeNotes(timed, new Map([["c1", 8], ["c2", 3]]));
    expect(short.writerNotes).toEqual(["Kept note.", "Shot 2's lines need about 8 s; the shot is 3 s. Lengthen it or move a line."]);
  });
});

describe("changing a line's words and speaker on the prompt node (D690)", () => {
  const multishotLines = [
    { text: "Hi!", speaker: "Ramya" },
    { text: "Hello.", speaker: "Ram" },
    { text: "Sale.", speaker: "narrator" },
  ];

  it("changes the words in this plan only, marks the line edited, and is saved", () => {
    const next = setLineWords(plan, "L2", "  Hello there.  ");
    expect(next.lines![1]).toMatchObject({ text: "Hello there.", edited: true });
    expect(next.lines![0]).toBe(plan.lines![0]);
    expect(planIsDirty(plan, next)).toBe(true);
    expect(planLinesStale(next, multishotLines)).toBe(false);
    expect(planLinesStale(plan, [{ text: "Hi there!", speaker: "Ramya" }, ...multishotLines.slice(1)])).toBe(true);
  });

  it("refuses empty or unchanged words", () => {
    expect(setLineWords(plan, "L1", "  ")).toBe(plan);
    expect(setLineWords(plan, "L1", "Hi!")).toBe(plan);
    expect(setLineWords(plan, "L9", "x")).toBe(plan);
  });

  it("gives a line to another person: off-screen where the shot keeps them out, never said to themselves", () => {
    const out = setLineSpeaker(plan, "L1", "ram");
    expect(out.lines![0]).toMatchObject({ castId: "ram", speaker: "Ram", narrator: false, saidBy: "Ram", edited: true });
    expect(out.beats[0].speech![0].onScreen).toBe(false);
    const inShot = setLineSpeaker(setLineChoice(plan, "L2", { to: "ramya" }), "L2", "ramya");
    expect(inShot.beats[2].speech![0]).toMatchObject({ to: "camera", onScreen: false });
    expect(planLinesStale(out, multishotLines)).toBe(false);
  });

  it("makes a line a voiceover, heard off-screen", () => {
    const out = setLineSpeaker(plan, "L2", NARRATOR);
    expect(out.lines![1]).toMatchObject({ castId: null, narrator: true, speaker: "narrator" });
    expect(out.beats[2].speech![0].onScreen).toBe(false);
    expect(setLineSpeaker(plan, "L3", NARRATOR)).toBe(plan);
    expect(setLineSpeaker(plan, "L1", "nobody-known")).toBe(plan);
  });

  it("offers each person of the clip once, then the voiceover", () => {
    const row = beatLineRows(plan).get("c1")![0];
    expect(row.speakerValue).toBe("ramya");
    expect(row.speakers.map((s) => s.value)).toEqual(["ramya", "ram", NARRATOR]);
    expect(beatLineRows(plan).get("c4")![0].speakerValue).toBe(NARRATOR);
  });
});
