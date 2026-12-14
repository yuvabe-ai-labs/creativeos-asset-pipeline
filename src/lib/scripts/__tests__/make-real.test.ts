import { describe, it, expect } from "vitest";
import type { Avatar } from "@/lib/avatars/schema";
import { buildEditPrompt } from "@/lib/image-gen/edit-prompt";
import { drawnFromItems, drawnFromUrls, isHouseStyleUrl, keptDrawnFrom, stillTitle } from "../make-real";

// D626 — Make real reads back what a storyboard sketch was drawn from.
const HOUSE = "https://cdn/clients/c/scripts/s/assets/house-style-v1.jpg";

describe("drawnFromUrls", () => {
  it("has nothing to make real in a panel drawn real, which sent no house style (D630)", () => {
    expect(drawnFromUrls({ source: "storyboard", referenceImageUrls: ["a", "b"] })).toEqual([]);
  });

  it("is the storyboard version's pictures without the house style, once each", () => {
    expect(drawnFromUrls({ source: "storyboard", referenceImageUrls: ["a", "b", "a", HOUSE] })).toEqual(["a", "b"]);
    expect(isHouseStyleUrl(HOUSE)).toBe(true);
    expect(isHouseStyleUrl("https://cdn/house.jpg")).toBe(false);
  });
  it("is empty for any other version", () => {
    expect(drawnFromUrls({ referenceImageUrls: ["a"] })).toEqual([]);
    expect(drawnFromUrls(null)).toEqual([]);
  });
});

describe("drawnFromItems", () => {
  const avatar = {
    id: "av", name: "James", front: { url: "front" }, sheet: null,
    sheetViews: { front: { url: "front" }, left: { url: "left" }, right: null, back: { url: "back" } },
  } as unknown as Avatar;
  const nodes = [
    { id: "p", type: "product", data: { productId: "pack", name: "Jackfruit365 pack", images: [{ url: "pack-1" }, { url: "pack-2" }] } },
    { id: "l", type: "composite", data: { scriptAsset: { kind: "location", id: "studio", name: "Studio Space" }, parsed: "plate" } },
  ];
  it("groups an avatar's views and a product's angles, names the place, and lists the rest on their own", () => {
    const items = drawnFromItems(["front", "plate", "left", "pack-1", "back", "pack-2", "mystery"], { avatars: [avatar], nodes });
    expect(items.map((i) => [i.label, i.kind, i.urls])).toEqual([
      ["James", "avatar", ["front", "left", "back"]],
      ["Studio Space", "location", ["plate"]],
      ["Jackfruit365 pack", "product", ["pack-1", "pack-2"]],
      ["Picture 4", "picture", ["mystery"]],
    ]);
  });
});

describe("keptDrawnFrom and stillTitle", () => {
  it("keeps only recorded pictures the request names, and all of them when it names none", () => {
    expect(keptDrawnFrom(["a", "b"], ["b", "z"])).toEqual(["b"]);
    expect(keptDrawnFrom(["a", "b"], undefined)).toEqual(["a", "b"]);
  });
  it("turns a storyboard's title into the still's, and leaves any other title", () => {
    expect(stillTitle("S3 · PRODUCT INTRODUCTION — storyboard")).toBe("S3 · PRODUCT INTRODUCTION — still");
    expect(stillTitle("My picture")).toBe("My picture");
  });
});

describe("the Make real edit template", () => {
  it("uses the sketch for its layout only and asks for a photograph", () => {
    const p = buildEditPrompt({ instruction: "the same framing", intent: "real" });
    expect(p).toMatch(/^Image 1 is a storyboard sketch\. Use it only for its framing/);
    expect(p).toContain("make it a real photograph: the same framing.");
    expect(p).toMatch(/never a drawing, illustration, line art, marker or wash/);
  });
});
