import { describe, expect, it } from "vitest";
import { PANEL_STYLE_BLOCK, styleReferenceClause } from "@/lib/scripts/visualise/panel-prompt";
import { reel, shot } from "../../__tests__/fixtures";
import { buildSketchPrompt } from "../sketch-prompt";

const r = reel({ place: "Bathroom mirror" });
const s = shot(2);
const prompt = buildSketchPrompt({ reel: r, shot: s, pictureCount: 3 });

describe("a sketch's prompt", () => {
  it("draws the shot as it is written, in its place, in the house style", () => {
    for (const words of [s.text.happens, s.text.framing, s.text.movement, s.text.product, s.text.begins, s.text.camera, s.text.light]) expect(prompt).toContain(words);
    expect(prompt).toContain("Bathroom mirror");
    expect(prompt.startsWith(PANEL_STYLE_BLOCK)).toBe(true);
  });
  it("says which reference images are the product and which is the drawing style", () => {
    expect(prompt).toContain("Reference images 1 to 3 show the product");
    expect(prompt).toContain(styleReferenceClause(4));
    expect(buildSketchPrompt({ reel: r, shot: s, pictureCount: 1 })).toContain("Reference image 1 shows the product");
    const none = buildSketchPrompt({ reel: r, shot: s, pictureCount: 0 });
    expect(none).not.toContain("show the product");
    expect(none).toContain(styleReferenceClause(1));
  });
  it("names who is on screen only when somebody is", () => {
    expect(prompt).toContain("Who 1");
    expect(buildSketchPrompt({ reel: reel({ onScreen: "hands" }), shot: s, pictureCount: 1 })).toContain("Only hands");
    const nobody = buildSketchPrompt({ reel: reel({ onScreen: "none" }), shot: s, pictureCount: 1 });
    expect(nobody).not.toContain("Who 1");
    expect(nobody).toContain("draw no people");
  });
  it("never carries what is said or heard", () => {
    expect(prompt).not.toContain(s.text.line);
    expect(prompt).not.toContain(s.text.sound);
    expect(prompt).not.toContain(s.text.speaker + " says");
  });
});
