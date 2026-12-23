import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/openai/server", () => ({ createOpenAI: vi.fn() }));
vi.mock("@/lib/db/script-visualise", () => ({ fillCastPortraits: vi.fn() }));

import { parsePortrait, castPortraits, voiceLabelsOf } from "../portraits";
import { makeAvatar } from "@/lib/avatars/__tests__/fixtures";

describe("parsePortrait (D688)", () => {
  it("keeps a look and a voice, trimmed", () => {
    expect(parsePortrait({ look: " long black hair, pink kurta ", voice: "woman, 40s, Tamil accent" }))
      .toEqual({ look: "long black hair, pink kurta", voice: "woman, 40s, Tamil accent" });
  });
  it("refuses anything else", () => {
    expect(parsePortrait(null)).toBeNull();
    expect(parsePortrait({ look: "", voice: "x" })).toBeNull();
    expect(parsePortrait({ look: "x" })).toBeNull();
  });
});

describe("voiceLabelsOf", () => {
  it("is a named voice's labels in words, and nothing for a native voice", () => {
    expect(voiceLabelsOf(makeAvatar({ voice: { mode: "named", voiceId: "v", name: "V", labels: { gender: "female", accent: "indian", age: undefined }, previewUrl: null } })))
      .toBe("gender: female, accent: indian");
    expect(voiceLabelsOf(makeAvatar({ voice: { mode: "native" } }))).toBe("");
  });
});

describe("castPortraits (D688)", () => {
  const ramya = makeAvatar({ id: "a-ramya", name: "Ramya" });

  it("uses what the script has and writes only what is missing, saving it once", async () => {
    const write = vi.fn(async () => ({ look: "pink kurta", voice: "woman, 30s, Tamil accent" }));
    const save = vi.fn(async () => {});
    const out = await castPortraits({
      clientId: "c1", scriptId: "s1",
      members: [
        { castId: "ramya", description: "Woman, 30s", look: "", voice: "", avatar: ramya },
        { castId: "ram", description: "Man", look: "navy t-shirt", voice: "man, 30s", avatar: makeAvatar({ id: "a-ram" }) },
      ],
    }, { write, save });
    expect(out.get("ramya")).toEqual({ look: "pink kurta", voice: "woman, 30s, Tamil accent" });
    expect(out.get("ram")).toEqual({ look: "navy t-shirt", voice: "man, 30s" });
    expect(write).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("c1", "s1", { ramya: { look: "pink kurta", voice: "woman, 30s, Tamil accent" } });
  });

  it("keeps an operator's half, and a failed write leaves the member as it was", async () => {
    const write = vi.fn(async () => null);
    const save = vi.fn(async () => {});
    const out = await castPortraits({
      clientId: "c1", scriptId: "s1",
      members: [{ castId: "ramya", description: "", look: "pink kurta", voice: "", avatar: ramya }],
    }, { write, save });
    expect(out.get("ramya")).toEqual({ look: "pink kurta", voice: "" });
    expect(save).not.toHaveBeenCalled();
  });

  it("never calls the model for an avatar with no front picture", async () => {
    const write = vi.fn();
    await castPortraits({
      clientId: "c1", scriptId: "s1",
      members: [{ castId: "ramya", description: "", look: "", voice: "", avatar: makeAvatar({ front: null }) }],
    }, { write, save: vi.fn() });
    expect(write).not.toHaveBeenCalled();
  });

  it("a failed save never fails the write", async () => {
    const out = await castPortraits({
      clientId: "c1", scriptId: "s1",
      members: [{ castId: "ramya", description: "", look: "", voice: "", avatar: ramya }],
    }, { write: async () => ({ look: "a", voice: "b" }), save: async () => { throw new Error("conflict"); } });
    expect(out.get("ramya")).toEqual({ look: "a", voice: "b" });
  });
});

describe("castPortraits writes again over filler words (D692)", () => {
  it("a stored voice that says the accent is unspecified is written again, with the region and the avatar's notes", async () => {
    const write = vi.fn(async () => ({ look: "navy t-shirt", voice: "Male, late 20s, Indian English, easygoing" }));
    const out = await castPortraits({
      clientId: "c1", scriptId: "s1", region: "Urban India",
      members: [{ castId: "kuber", description: "", look: "navy t-shirt", voice: "Male, late 20s; accent and background unspecified", avatar: makeAvatar({ story: "Delhi office worker" }) }],
    }, { write, save: vi.fn(async () => {}) });
    expect(write).toHaveBeenCalledWith(expect.objectContaining({ region: "Urban India", avatarNotes: expect.stringContaining("Delhi office worker") }), undefined);
    expect(out.get("kuber")?.voice).toBe("Male, late 20s, Indian English, easygoing");
  });
  it("never keeps a filler part the model writes", () => {
    expect(parsePortrait({ look: "grey polo.", voice: "Male, 30s; accent unknown. Dry." })).toEqual({ look: "grey polo", voice: "Male, 30s; dry" });
  });
});
