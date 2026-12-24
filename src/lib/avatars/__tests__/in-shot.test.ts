import { describe, it, expect } from "vitest";
import { inShotDefault, inShotWhyText, listLabels, mentionsName, type ShotOnScreen } from "../in-shot";

const shot = (label: string | null, onScreen: string[] | null, text = "", speaker: string | null = null): ShotOnScreen =>
  ({ label, onScreen, speaker, text });

describe("inShotDefault (D687)", () => {
  it("is on when the avatar is not linked to a cast member", () => {
    expect(inShotDefault({ castId: null, name: "Ramya", shots: [shot("S1", [])] }))
      .toEqual({ inShot: true, why: { kind: "unlinked" } });
  });
  it("is on when no shot is traced to the script", () => {
    expect(inShotDefault({ castId: "ramya", name: "Ramya", shots: [shot(null, null), shot(null, null)] }))
      .toEqual({ inShot: true, why: { kind: "unknown" } });
  });
  it("is on, naming the shots, when the script puts them on screen", () => {
    expect(inShotDefault({ castId: "ramya", name: "Ramya", shots: [shot("S1", ["ramya"]), shot("S2", []), shot("S3", ["ram", "ramya"])] }))
      .toEqual({ inShot: true, why: { kind: "onScreen", labels: ["S1", "S3"] } });
  });
  it("stays on when they are in no known shot but a shot was added by hand", () => {
    expect(inShotDefault({ castId: "ramya", name: "Ramya", shots: [shot("S1", []), shot("S2", ["ram"]), shot(null, null)] }))
      .toEqual({ inShot: true, why: { kind: "someUnknown", notIn: ["S1", "S2"] } });
  });
  it("stays on when a shot's text names them but its list leaves them out", () => {
    expect(inShotDefault({ castId: "ramya", name: "Ramya", shots: [shot("S1", ["ram"], "Ram hands Ramya the box")] }))
      .toEqual({ inShot: true, why: { kind: "mentioned", label: "S1" } });
  });
  it("is off only when every shot is known and none has or names them", () => {
    expect(inShotDefault({ castId: "ramya", name: "Ramya", shots: [shot("S4", [], "A stack of sarees"), shot("S5", ["ram"], "Ram smiles")] }))
      .toEqual({ inShot: false, why: { kind: "offScreen" } });
  });
  it("is on for a node with no shots at all", () => {
    expect(inShotDefault({ castId: "ramya", name: "Ramya", shots: [] }).inShot).toBe(true);
  });
});

describe("mentionsName", () => {
  it("matches the whole name, case aside", () => {
    expect(mentionsName("Close-up on RAMYA stopping", "Ramya")).toBe(true);
  });
  it("never matches a longer word or another number", () => {
    expect(mentionsName("Ramyas bag", "Ramya")).toBe(false);
    expect(mentionsName("Woman 3 twirls", "Woman 1 (Lead)")).toBe(false);
    expect(mentionsName("Woman 10 twirls", "Woman 1 (Lead)")).toBe(false);
    expect(mentionsName("Woman 1 twirls", "Woman 1 (Lead)")).toBe(true);
  });
  it("works for names that are not in Latin letters", () => {
    expect(mentionsName("ரம்யா நிற்கிறாள்", "ரம்யா")).toBe(true);
  });
  it("never matches an empty name", () => {
    expect(mentionsName("anything", " (Lead) ")).toBe(false);
  });
});

describe("inShotWhyText", () => {
  it("says each reason in plain words", () => {
    expect(inShotWhyText({ kind: "unlinked" }, "Ramya")).toBe("Not linked to anyone in the script");
    expect(inShotWhyText({ kind: "unknown" }, "Ramya")).toBe("The script doesn't say who is in these shots");
    expect(inShotWhyText({ kind: "onScreen", labels: ["S1", "S3"] }, "Ramya")).toBe("On screen in S1 and S3, from the script");
    expect(inShotWhyText({ kind: "someUnknown", notIn: ["S1", "S2"] }, "Ramya")).toBe("Not in S1 and S2; the other shots aren't in the script");
    expect(inShotWhyText({ kind: "mentioned", label: "S2" }, "Ramya")).toBe("S2 mentions Ramya");
    expect(inShotWhyText({ kind: "offScreen" }, "Ramya")).toBe("Not on screen in these shots. Their lines are heard, not seen.");
  });
  it("lists labels once each", () => {
    expect(listLabels(["S1", "S1", "S2", "S3"])).toBe("S1, S2 and S3");
  });
});
