import { describe, it, expect } from "vitest";
import { lineOffWarning, peopleInShot, readPeopleSwitches, resolveShotPeople, type ScriptAvatar } from "../people";
import type { ScriptPeopleMap } from "@/lib/scripts/script-people-map";
import type { ShotOnScreen } from "../in-shot";

const people: ScriptPeopleMap = {
  cast: [
    { id: "ramya", name: "Ramya", avatarId: "a-ramya", isLead: true },
    { id: "ram", name: "Ram", avatarId: "a-ram", isLead: false },
  ],
  shots: [],
};
const shots: ShotOnScreen[] = [
  { label: "S5", onScreen: ["ram"], speaker: "ram", text: "Ram points at the machine" },
  { label: "S6", onScreen: [], speaker: "ram", text: "Close-up of the machine" },
];
const ram: ScriptAvatar = { avatarNodeId: "n-ram", avatarId: "a-ram", name: "Ram" };
const ramya: ScriptAvatar = { avatarNodeId: "n-ramya", avatarId: "a-ramya", name: "Ramya" };

describe("resolveShotPeople (D686)", () => {
  it("gives each script avatar its cast member and default, lead first", () => {
    const out = resolveShotPeople({ avatars: [ram, ramya], people, shots, promptData: {} });
    expect(out.map((p) => [p.avatarNodeId, p.castId, p.isLead, p.status, p.inShot])).toEqual([
      ["n-ramya", "ramya", true, "used", false],
      ["n-ram", "ram", false, "used", true],
    ]);
  });
  it("keeps the newest avatar of a cast member and marks the older one not used", () => {
    const older: ScriptAvatar = { avatarNodeId: "n-ram-old", avatarId: "a-ram", name: "Ram" };
    const out = resolveShotPeople({ avatars: [ram, older], people, shots, promptData: {} });
    expect(out.find((p) => p.avatarNodeId === "n-ram-old")!.status).toBe("duplicate");
    expect(peopleInShot(out).map((p) => p.avatarNodeId)).toEqual(["n-ram"]);
  });
  it("leaves an avatar the cast does not have on, as not linked", () => {
    const stranger: ScriptAvatar = { avatarNodeId: "n-x", avatarId: "a-x", name: "Priya" };
    const p = resolveShotPeople({ avatars: [stranger], people, shots, promptData: {} })[0];
    expect([p.castId, p.status, p.inShot, p.why.kind]).toEqual([null, "used", true, "unlinked"]);
  });
  it("does not use an avatar the cast does not have once everyone in the cast has one", () => {
    const extra: ScriptAvatar = { avatarNodeId: "n-old", avatarId: "a-old", name: "Lead" };
    const out = resolveShotPeople({ avatars: [extra, ram, ramya], people, shots, promptData: {} });
    expect(out.find((p) => p.avatarNodeId === "n-old")!.status).toBe("notInCast");
    expect(out[0].avatarNodeId).toBe("n-ramya");
    expect(peopleInShot(out).map((p) => p.avatarNodeId)).toEqual(["n-ram"]);
  });
  it("never makes an unused avatar the lead when the cast names none", () => {
    const noLead: ScriptPeopleMap = { ...people, cast: people.cast.map((c) => ({ ...c, isLead: false })) };
    const extra: ScriptAvatar = { avatarNodeId: "n-old", avatarId: "a-old", name: "Lead" };
    const out = resolveShotPeople({ avatars: [extra, ram, ramya], people: noLead, shots, promptData: {} });
    expect(out.find((p) => p.isLead)!.avatarNodeId).toBe("n-ram");
  });
  it("uses only the newest avatar when the script has no saved cast, as before", () => {
    const out = resolveShotPeople({ avatars: [ram, ramya], people: null, shots, promptData: {} });
    expect(out.map((p) => [p.avatarNodeId, p.status, p.inShot])).toEqual([["n-ram", "used", true], ["n-ramya", "noCast", true]]);
    expect(peopleInShot(out).map((p) => p.avatarNodeId)).toEqual(["n-ram"]);
  });
  it("lets a hand choice win, per person", () => {
    const out = resolveShotPeople({ avatars: [ram, ramya], people, shots, promptData: { presenters: { "n-ramya": { inShot: true } } } });
    expect(out.find((p) => p.avatarNodeId === "n-ramya")).toMatchObject({ inShot: true, chosen: true });
    expect(out.find((p) => p.avatarNodeId === "n-ram")).toMatchObject({ inShot: true, chosen: false });
  });
  it("reads an old node's single switch as the lead's choice", () => {
    const out = resolveShotPeople({ avatars: [ram, ramya], people, shots, promptData: { presenter: { inShot: true } } });
    expect(out.find((p) => p.isLead)).toMatchObject({ avatarNodeId: "n-ramya", inShot: true, chosen: true });
    expect(out.find((p) => !p.isLead)!.chosen).toBe(false);
  });
});

describe("readPeopleSwitches", () => {
  it("keeps only well-formed choices", () => {
    expect(readPeopleSwitches({ presenters: { a: { inShot: false }, b: { inShot: "yes" }, c: null } })).toEqual({ a: { inShot: false } });
    expect(readPeopleSwitches({})).toEqual({});
  });
});

describe("lineOffWarning", () => {
  it("warns when a person switched off has a line on camera in these shots", () => {
    const [ramP] = resolveShotPeople({ avatars: [ram], people, shots, promptData: { presenters: { "n-ram": { inShot: false } } } });
    expect(lineOffWarning(ramP, shots)).toBe("Ram has a line on camera in S5. With them switched off, it is said off-screen.");
  });
  it("says nothing when the person is in the shot or only speaks off-screen", () => {
    const [ramP] = resolveShotPeople({ avatars: [ram], people, shots, promptData: {} });
    expect(lineOffWarning(ramP, shots)).toBeNull();
    const offOnly = [{ label: "S6", onScreen: [], speaker: "ram", text: "" }];
    const [off] = resolveShotPeople({ avatars: [ram], people, shots: offOnly, promptData: { presenters: { "n-ram": { inShot: false } } } });
    expect(lineOffWarning(off, offOnly)).toBeNull();
  });
});
