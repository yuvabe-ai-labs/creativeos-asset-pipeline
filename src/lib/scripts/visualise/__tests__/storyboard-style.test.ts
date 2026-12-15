import { describe, it, expect } from "vitest";
import { parseRegionalKits } from "../kits";
import { panelInputs, panelReferenceCap } from "../panel-inputs";
import { panelChangePrompt, panelStyle, promptStyle, PANEL_REAL_STYLE_BLOCK, PANEL_STYLE_BLOCK } from "../panel-prompt";
import { shotKey } from "../keys";
import { staleReasons } from "../state";
import { seededModelCatalog } from "@/lib/ai-models/test-catalog";
import { imageModelsFrom } from "@/lib/ai-models/model-lists";
import { avatarMap, HUSBAND_AVATAR, linkedDoc, makeTake, MEENAKSHI_AVATAR, readyAvatar } from "./fixtures";

const images = imageModelsFrom(seededModelCatalog());
const avatars = avatarMap(readyAvatar(MEENAKSHI_AVATAR, "meenakshi"), readyAvatar(HUSBAND_AVATAR, "husband"));
const KITS = parseRegionalKits("Regional kits\n| Region | At the table | Kitchen and home | Wardrobe |\n| **Tamil Nadu** | Idli | Tawa | Saree |");
const sketchDoc = linkedDoc();
const realDoc = { ...sketchDoc, storyboardStyle: "real" as const };
const inputs = (d = sketchDoc) => panelInputs({ doc: d, shot: d.shots[0], avatars, kits: KITS, cap: panelReferenceCap(images) });

describe("storyboard style (D630)", () => {
  it("reads a script saved before the choice as a sketch", () => {
    expect(panelStyle(sketchDoc)).toBe("sketch");
    expect(panelStyle(realDoc)).toBe("real");
  });

  it("opens a real panel's prompt with the real block and no style image", () => {
    const real = inputs(realDoc).prompt;
    expect(real.startsWith(PANEL_REAL_STYLE_BLOCK)).toBe(true);
    expect(real).not.toContain("shows the drawing style");
    expect(inputs().prompt.startsWith(PANEL_STYLE_BLOCK)).toBe(true);
    expect(inputs().prompt).toContain("shows the drawing style");
  });

  it("keeps a sketch's fingerprint and changes a real one's", () => {
    const shot = sketchDoc.shots[0];
    expect(shotKey({ ...sketchDoc, storyboardStyle: "sketch" }, shot)).toBe(shotKey(sketchDoc, shot));
    expect(shotKey(realDoc, shot)).not.toBe(shotKey(sketchDoc, shot));
  });

  it("calls a panel drawn in the other style out of date for its style, not its shot", () => {
    const now = inputs(realDoc);
    expect(staleReasons(makeTake({ shotKey: inputs().shotKey, faces: now.faces }), now)).toEqual(["style"]);
    expect(staleReasons(makeTake({ shotKey: "changed", faces: now.faces }), now)).toEqual(["shot"]);
  });

  it("draws a prompt in the style its opening block names, else the script's", () => {
    expect(promptStyle(inputs(realDoc).prompt, "sketch")).toBe("real");
    expect(promptStyle(inputs().prompt, "real")).toBe("sketch");
    expect(promptStyle("A hand-written prompt.", "real")).toBe("real");
  });

  it("keeps a real panel's look on a change, without the style image", () => {
    const i = inputs(realDoc);
    const prompt = panelChangePrompt("she smiles", { shot: realDoc.shots[0], people: i.people, references: i.references, style: "real" });
    expect(prompt).toContain("real, photographic look");
    expect(prompt).not.toContain("shows the drawing style");
  });
});
