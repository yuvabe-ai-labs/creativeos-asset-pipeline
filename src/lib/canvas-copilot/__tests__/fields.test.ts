import { describe, expect, it } from "vitest";
import { fieldOf, promptText, shotAction, shotActionPatch } from "../fields";

describe("shotActionPatch", () => {
  it("sets the first row's description on empty data", () => {
    const patch = shotActionPatch({}, "Pour");
    expect(shotAction(patch)).toBe("Pour");
    expect(patch).toHaveProperty("script.visual_script.shots.0.description", "Pour");
  });
  it("changes only shots[0] and reads back", () => {
    const data = { script: { visual_script: { shots: [{ description: "a" }, { description: "b" }] } } };
    const patch = shotActionPatch(data, "X");
    expect(patch).toHaveProperty("script.visual_script.shots.1.description", "b");
    expect(shotAction(patch)).toBe("X");
  });
});

describe("promptText", () => {
  it("passes strings and rejects the rest", () => {
    expect(promptText("a")).toBe("a");
    expect(promptText({ beats: [] })).toBeNull();
    expect(promptText(null)).toBeNull();
  });
});

describe("fieldOf", () => {
  it("maps node types", () => {
    expect(fieldOf("shot")).toBe("shot.action");
    expect(fieldOf("prompt")).toBe("prompt.text");
    expect(fieldOf("video-prompt")).toBe("prompt.text");
    expect(fieldOf("multishot-prompt")).toBeNull();
    expect(fieldOf(undefined)).toBeNull();
  });
});
