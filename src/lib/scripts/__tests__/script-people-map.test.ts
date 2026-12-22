import { describe, it, expect } from "vitest";
import { savedScriptIdOf, scriptPeopleMap, shotsForNode } from "../script-people-map";

const doc = {
  cast: [
    { id: "ramya", name: "Ramya", avatarId: "a-ramya", isLead: true },
    { id: "ram", name: "Ram", avatarId: null, isLead: false },
    { id: 7, name: "broken" },
  ],
  shots: [
    { visual: "Ramya at the machine", vo: "Hi", onScreen: ["ramya"], voSpeaker: "ramya" },
    { visual: "Close-up of the machine", vo: "", onScreen: [] },
    { visual: "Both laugh", vo: "Wow" },
  ],
};

describe("scriptPeopleMap (D686)", () => {
  it("keeps valid cast entries and maps canvas shots to script shots by label", () => {
    const map = scriptPeopleMap(["S1", "S2", "S3"], doc)!;
    expect(map.cast).toEqual([
      { id: "ramya", name: "Ramya", avatarId: "a-ramya", isLead: true },
      { id: "ram", name: "Ram", avatarId: null, isLead: false },
    ]);
    expect(map.shots[0]).toEqual({ label: "S1", onScreen: ["ramya"], speaker: "ramya", text: "Ramya at the machine Hi" });
    expect(map.shots[1].onScreen).toEqual([]);
    // A script shot with no on-screen list is not known.
    expect(map.shots[2].onScreen).toBeNull();
  });
  it("leaves a canvas shot whose label has no script shot unknown", () => {
    const map = scriptPeopleMap(["S1", "HOOK"], doc)!;
    expect(map.shots[1]).toEqual({ label: "HOOK", onScreen: null, speaker: null, text: "" });
  });
  it("is null without a saved script", () => {
    expect(scriptPeopleMap(["S1"], null)).toBeNull();
  });
});

describe("shotsForNode", () => {
  const map = scriptPeopleMap(["S1", "S2", "S3"], doc)!;
  it("gives one entry per node shot, from the script shot each came from", () => {
    expect(shotsForNode(map, { shotIndexes: [1, 0], positions: 2 }).map((s) => s.label)).toEqual(["S2", "S1"]);
  });
  it("leaves cuts added by hand unknown", () => {
    const shots = shotsForNode(map, { shotIndexes: [0], positions: 3 });
    expect(shots.map((s) => s.onScreen)).toEqual([["ramya"], null, null]);
  });
  it("is every shot unknown without a map", () => {
    expect(shotsForNode(null, { shotIndexes: [0, 1], positions: 2 }).every((s) => s.onScreen === null)).toBe(true);
  });
});

describe("savedScriptIdOf (D686)", () => {
  it("reads the node's own id first, then an older node's assets or storyboard", () => {
    expect(savedScriptIdOf({ scriptId: "own", assets: { scriptId: "a" } })).toBe("own");
    expect(savedScriptIdOf({ assets: { scriptId: "a" }, storyboard: { scriptId: "b" } })).toBe("a");
    expect(savedScriptIdOf({ storyboard: { scriptId: "b" } })).toBe("b");
    expect(savedScriptIdOf({ title: "pasted" })).toBeNull();
  });
});
