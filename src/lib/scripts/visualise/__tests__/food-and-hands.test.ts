import { describe, it, expect } from "vitest";
import { parseRegionalKits } from "../kits";
import { panelInputs, panelReferenceCap } from "../panel-inputs";
import { foodClause, showsFood } from "../panel-prompt";
import { applyAssetOp } from "@/lib/scripts/assets";
import { foodBlock, EMPTY_STORY } from "@/lib/nodes/multishot-story";
import { FOOD_NEGATIVE, withFoodNegative } from "@/lib/video-gen/food-negative";
import { seededModelCatalog } from "@/lib/ai-models/test-catalog";
import { imageModelsFrom } from "@/lib/ai-models/model-lists";
import { avatarMap, HUSBAND_AVATAR, linkedDoc, MEENAKSHI_AVATAR, readyAvatar } from "./fixtures";

// D634 — food, drink and hands: generic, for any brand, dish or cuisine.
const images = imageModelsFrom(seededModelCatalog());
const avatars = avatarMap(readyAvatar(MEENAKSHI_AVATAR, "meenakshi"), readyAvatar(HUSBAND_AVATAR, "husband"));
const KITS = parseRegionalKits("Regional kits\n| Region | At the table | Kitchen and home | Wardrobe |\n| **Tamil Nadu** | Idli | Tawa | Saree |");

describe("food and hands (D634)", () => {
  it("knows a shot that makes, serves or eats food", () => {
    expect(showsFood("A hand stirs the mixture in a steel bowl.")).toBe(true);
    expect(showsFood("She pours tea into two cups.")).toBe(true);
    expect(showsFood("The founder at the counter, pack beside him.")).toBe(false);
  });

  it("tells a food shot's panel how the dish is made and to keep it physically true", () => {
    const clause = foodClause("Flatbread: rolled thin, cooked on a flat pan, turned by hand.");
    expect(clause).toContain("How the food in this reel is made and served");
    expect(clause).toContain("one of each tool");
    expect(foodClause(undefined)).not.toContain("How the food");
  });

  it("draws a product at its real size with what is inside it, from the product's own words", () => {
    const base = linkedDoc();
    const shot = { ...base.shots[0], visual: "A hand scoops the flour into the bowl and stirs it.", products: ["p1"] };
    const doc = { ...base, products: [{ id: "p1", name: "Flour pouch", images: [], size: "200 g pouch", looks: "fine flour, warm beige" }], shots: [shot, ...base.shots.slice(1)] };
    const prompt = panelInputs({ doc, shot, avatars, kits: KITS, cap: panelReferenceCap(images) }).prompt;
    expect(prompt).toContain("Flour pouch is 200 g pouch: draw it at that size");
    expect(prompt).toContain("Inside Flour pouch, and wherever it is poured, spooned or mixed in: fine flour, warm beige.");
    expect(prompt).toContain("Every step it shows is physically true");
  });

  it("sets a product's size and look by hand, leaving the other as it was", () => {
    const doc = { ...linkedDoc(), products: [{ id: "p1", name: "Pouch", images: [], size: "200 g" }] };
    const r = applyAssetOp(doc, { op: "set_product_details", productId: "p1", looks: "beige flour" });
    expect(r.ok && r.doc.products[0]).toMatchObject({ size: "200 g", looks: "beige flour" });
  });

  it("gives the writer how the food is made and the products as they are, and nothing when the script says neither", () => {
    const block = foodBlock({ ...EMPTY_STORY, howItsMade: "Tea: brewed in a small pan, poured through a strainer.", productDetails: [{ name: "Tea pack", size: "250 g box", looks: "" }] });
    expect(block).toContain("How it's made");
    expect(block).toContain("- Tea pack: size 250 g box");
    expect(foodBlock(EMPTY_STORY)).toBe("");
  });

  it("adds the food avoid words only to a clip that handles food, once", () => {
    expect(withFoodNegative("blurry", "A hand pours milk into the jar.")).toBe(`blurry, ${FOOD_NEGATIVE}`);
    expect(withFoodNegative("blurry", "The founder speaks to camera.")).toBe("blurry");
    expect(withFoodNegative(`blurry, ${FOOD_NEGATIVE}`, "She stirs the pot.")).toBe(`blurry, ${FOOD_NEGATIVE}`);
  });
});
