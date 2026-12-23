import { describe, it, expect } from "vitest";
import { clipPeople, onScreenByCut, lineCast } from "../clip-people";
import type { ShotPerson } from "@/lib/avatars/people";

const person = (castId: string | null, avatarNodeId: string, name: string, over: Partial<ShotPerson> = {}): ShotPerson => ({
  avatarNodeId, avatarId: `a-${avatarNodeId}`, name, castId, castName: castId ? name : null, isLead: false, status: "used",
  inShot: true, chosen: false, why: { kind: "onScreen", labels: [] } as never, ...over,
});

describe("clipPeople (D687)", () => {
  it("is the cast members in the shot, with the handle their front picture has", () => {
    const out = clipPeople({
      people: [
        person("ramya", "n1", "Ramya", { isLead: true }),
        person("ram", "n2", "Ram", { inShot: false }),
        person(null, "n3", "Stranger"),
        person("kumar", "n4", "Kumar"),
      ],
      roster: [{ id: "n1", handle: "ramya" }, { id: "n1:sheet", handle: "ramya-sheet" }, { id: "n3", handle: "stranger" }],
      portraits: new Map([["ramya", { look: "pink kurta", voice: "woman, 30s" }]]),
    });
    expect(out).toEqual([{ castId: "ramya", name: "Ramya", handle: "ramya", refId: "n1", look: "pink kurta", voice: "woman, 30s", isLead: true }]);
  });
});

describe("onScreenByCut", () => {
  it("is each cut's on-screen cast ids, with people switched on by hand, or null with no script shot", () => {
    expect(onScreenByCut({ cutIds: ["c1", "c2", "c3"], shotIndexes: [2, 0], onScreen: [["ram"], [], ["ramya"]], chosenOn: ["kumar"] }))
      .toEqual({ c1: ["ramya", "kumar"], c2: ["ram", "kumar"], c3: null });
  });
});

describe("lineCast", () => {
  it("lets a line name a cast member by their avatar's name too", () => {
    expect(lineCast([{ id: "ramya", name: "Ramya" } as never], [person("ramya", "n1", "Ramya K")]))
      .toEqual([{ id: "ramya", name: "Ramya", aliases: ["Ramya K"] }]);
  });
});
