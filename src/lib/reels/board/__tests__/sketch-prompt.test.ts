import { describe, expect, it } from "vitest";
import { reel, shot } from "../../__tests__/fixtures";
import { LINE_STYLE_BLOCK, LINE_STYLE_REF, lineStyleReferenceClause } from "../line-style";
import { buildSketchPrompt } from "../sketch-prompt";

const r = reel({ place: "Bathroom mirror" });
const s = shot(2);
const prompt = buildSketchPrompt({ reel: r, shot: s, pictureCount: 3 });

describe("a sketch's prompt", () => {
  it("draws the shot as it is written, in its place, in the line look", () => {
    for (const words of [s.text.happens, s.text.framing, s.text.movement, s.text.product, s.text.begins, s.text.camera, s.text.light]) expect(prompt).toContain(words);
    expect(prompt).toContain("Bathroom mirror");
    expect(prompt.startsWith(LINE_STYLE_BLOCK)).toBe(true);
  });
  it("says which reference images are the product and which is the drawing style", () => {
    expect(prompt).toContain("Reference images 1 to 3 show the product");
    expect(prompt).toContain(lineStyleReferenceClause(4));
    expect(buildSketchPrompt({ reel: r, shot: s, pictureCount: 1 })).toContain("Reference image 1 shows the product");
    const none = buildSketchPrompt({ reel: r, shot: s, pictureCount: 0 });
    expect(none).not.toContain("show the product");
    expect(none).toContain(lineStyleReferenceClause(1));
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

describe("a sketch's prompt, drawn from the reel's avatar (D715)", () => {
  const withPerson = buildSketchPrompt({ reel: r, shot: s, pictureCount: 2, hasPerson: true });

  it("names the avatar's picture after the product's, and the drawing style after it", () => {
    expect(withPerson).toContain("Reference images 1 to 2 show the product");
    expect(withPerson).toContain("Reference image 3 shows the person on screen: draw this same person in every shot");
    expect(withPerson).toContain(lineStyleReferenceClause(4));
  });
  it("leaves out who the reel is for: the picture says who is on screen", () => {
    expect(withPerson).not.toContain("Who 1");
    expect(withPerson).toContain("the person of the reference image");
  });
  it("names no person's picture for hands or nobody on screen", () => {
    const hands = buildSketchPrompt({ reel: reel({ onScreen: "hands" }), shot: s, pictureCount: 2, hasPerson: true });
    expect(hands).not.toContain("shows the person on screen");
    expect(hands).toContain(lineStyleReferenceClause(3));
  });
});

describe("a sketch's prompt, in the line look (D745)", () => {
  const drawn = buildSketchPrompt({ reel: r, shot: s, pictureCount: 2, hasPerson: true });

  it("draws in the line look: fine pen, no colour, no fills", () => {
    expect(drawn.startsWith(LINE_STYLE_BLOCK)).toBe(true);
    expect(drawn).toContain("Never heavy or bold");
    expect(drawn).toContain("No colour at all");
    expect(drawn).not.toContain("marker-and-wash");
  });
  it("names the style picture last, after the product and the person", () => {
    expect(drawn).toContain("Reference image 4 shows the drawing style only");
  });
  it("dresses the person as their picture shows, unless the shot's words name other clothes", () => {
    expect(drawn).toContain("Draw them in the clothes this picture shows, the same in every shot, unless the shot's words name other clothes.");
    expect(drawn).toContain("as a line drawing, never as a photo");
  });
  it("draws the pack as an outline with a blank label, and no words anywhere", () => {
    const p = buildSketchPrompt({ reel: r, shot: s, pictureCount: 1 });
    expect(p).toContain("leave its label blank");
    expect(p).toContain("No words, letters, captions, labels or logos anywhere in the frame, the product's own label included.");
    expect(p).not.toContain("except what is printed on the product itself");
  });
  it("draws hands only and nobody on screen as before, in the line look", () => {
    const hands = buildSketchPrompt({ reel: reel({ onScreen: "hands" }), shot: s, pictureCount: 1 });
    expect(hands.startsWith(LINE_STYLE_BLOCK)).toBe(true);
    expect(hands).toContain("Only hands are on screen: one person's two hands and the product. Draw no face.");
    const nobody = buildSketchPrompt({ reel: reel({ onScreen: "none" }), shot: s, pictureCount: 1 });
    expect(nobody.startsWith(LINE_STYLE_BLOCK)).toBe(true);
    expect(nobody).toContain("draw no people");
  });
});

describe("a sketch's prompt lets the shot's framing decide what is in frame", () => {
  const FRAME = "The shot's framing and camera decide what is in the frame. A close-up fills the frame with what the framing names (hands, an arm, the product) and crops everything else out";
  const withPerson = buildSketchPrompt({ reel: r, shot: s, pictureCount: 2, hasPerson: true });

  it("says so for every reel, after the shot's words", () => {
    for (const p of [prompt, withPerson, buildSketchPrompt({ reel: reel({ onScreen: "none" }), shot: s, pictureCount: 1 })]) {
      expect(p).toContain(FRAME);
      expect(p.indexOf(FRAME)).toBeGreaterThan(p.indexOf("- Light:"));
    }
  });
  it("draws a person's face only when the shot names it", () => {
    expect(withPerson).toContain("draw the person's face only when the framing or what happens names it.");
    expect(withPerson).toContain("Their pose comes from the shot, and so does how much of them is in frame;");
    expect(buildSketchPrompt({ reel: reel({ onScreen: "hands" }), shot: s, pictureCount: 1 })).not.toContain("person's face only");
  });
  it("is drawn after a style picture with nothing of a reel in it", () => {
    expect(LINE_STYLE_REF.id).toBe("reel-line-style-v2");
    expect(lineStyleReferenceClause(4)).toContain("never copy its buildings, street, objects or layout");
  });
});
