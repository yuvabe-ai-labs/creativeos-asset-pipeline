import { describe, it, expect } from "vitest";
import { makeAvatar } from "@/lib/avatars/__tests__/fixtures";
import { parseRegionalKits } from "../kits";
import {
  blankAreas, panelAspect, PANEL_FRAMING_CLAUSE, PANEL_NO_GRAPHICS_CLAUSE, PANEL_ONE_PRODUCT_CLAUSE, PANEL_ONLY_WHAT_THE_SHOT_NAMES_CLAUSE,
} from "../panel-prompt";
import { castReadyForPanels, estimatePanelCredits, panelInputs, panelReferenceCap, type PanelInputs } from "../panel-inputs";
import { shotKey } from "../keys";
import { PANEL_GROUP_CLAUSE } from "../panel-prompt";
import type { ScriptDoc } from "@/lib/scripts/schema";
import { seededPrice } from "@/lib/ai-models/test-prices";
import { estimateAvatarImageCredits } from "@/lib/avatars/generation";
import { seededModelCatalog, seededSettingsRow, withModel } from "@/lib/ai-models/test-catalog";
import { imageModelsFrom } from "@/lib/ai-models/model-lists";
import { isPanelModel, panelModelIds, PANEL_MODEL_ID } from "../constants";
import {
  avatarMap, HUSBAND_AVATAR, linkedDoc, MEENAKSHI_AVATAR, readyAvatar, reel01Doc,
} from "./fixtures";

const S = seededSettingsRow();
// The estimate's working, on a model with a seeded price (the panel default's is not in the frozen seeds).
const PRICED = "gemini:gemini-nano-banana-2.1";

const images = imageModelsFrom(seededModelCatalog());
const KITS = parseRegionalKits(
  "Regional kits\n| Region | At the table | Kitchen and home | Wardrobe |\n| **Tamil Nadu** | Idli and dosa | Iron tawa, kolam, steel dabba | Cotton saree; veshti |",
);
const doc = linkedDoc();
const shot = (id: string) => doc.shots.find((s) => s.id === id)!;
const avatars = avatarMap(readyAvatar(MEENAKSHI_AVATAR, "meenakshi"), readyAvatar(HUSBAND_AVATAR, "husband"));
const inputs = (id: string, cap = panelReferenceCap(images), map = avatars, d = doc) =>
  panelInputs({ doc: d, shot: d.shots.find((s) => s.id === id)!, avatars: map, kits: KITS, cap });

describe("castReadyForPanels (D341)", () => {
  it("needs a saved, live avatar with a current four-view sheet", () => {
    expect(castReadyForPanels(readyAvatar(MEENAKSHI_AVATAR, "m"))).toBe(true);
    expect(castReadyForPanels(readyAvatar(MEENAKSHI_AVATAR, "m", { status: "draft" }))).toBe(false);
    expect(castReadyForPanels(readyAvatar(MEENAKSHI_AVATAR, "m", { sheetStale: true }))).toBe(false);
    expect(castReadyForPanels(readyAvatar(MEENAKSHI_AVATAR, "m", { archivedAt: "2026-10-08T00:00:00.000Z" }))).toBe(false);
    expect(castReadyForPanels(makeAvatar({ sheetViews: null }))).toBe(false);
    expect(castReadyForPanels(undefined)).toBe(false);
  });
});

/** A reference as "cast:view", or (D449) as its asset and id. */
const refLabel = (r: PanelInputs["references"][number]) =>
  "castId" in r ? `${r.castId}:${r.view}` : "asset" in r ? `${r.asset}:${r.assetId}` : "panel";

describe("panelInputs on Reel 01 (D342)", () => {
  it("sends both people's four views for a two-person shot, fronts first, and numbers them in the prompt", () => {
    const s06 = inputs("s06");
    expect(s06.references.map(refLabel)).toEqual([
      "meenakshi:front", "husband:front",
      "meenakshi:left", "meenakshi:right", "meenakshi:back",
      "husband:left", "husband:right", "husband:back",
    ]);
    expect(s06.prompt).toContain("Reference images 1 (front), 3 (left), 4 (right), 5 (back) show this person.");
    expect(s06.prompt).toContain("Reference images 2 (front), 6 (left), 7 (right), 8 (back) show this person.");
    expect(s06.prompt).toContain("Meenakshi, 54, Chennai.");
    expect(s06.prompt).toContain("Her husband, 58, in a veshti.");
    expect(s06.waitingFor).toEqual([]);
  });

  it("keeps everyone in a group shot clear of the side edges (D692)", () => {
    expect(inputs("s06").prompt).toContain(PANEL_GROUP_CLAUSE);
    const solo = doc.shots.find((x) => x.onScreen.length === 1);
    if (solo) expect(inputs(solo.id).prompt).not.toContain(PANEL_GROUP_CLAUSE);
  });

  it("keeps every front when the model's reference cap is short, dropping other views first", () => {
    const s06 = inputs("s06", 5);
    expect(s06.references.map(refLabel)).toEqual([
      "meenakshi:front", "husband:front", "meenakshi:left", "meenakshi:right", "meenakshi:back",
    ]);
    expect(s06.prompt).toContain("Reference images 2 (front) show this person.");
  });

  it("dresses each person exactly as their reference images, whatever the description says they wear elsewhere", () => {
    // Testing on staging: Meenakshi's description says "Cotton saree in the kitchen, silk with a
    // zari border for guests"; a kitchen shot drew a grey cotton saree over her cream silk views.
    const p = inputs("s02").prompt;
    expect(p).toContain("Dress them exactly as in those images: the same garments, colours and borders in every panel");
    expect(p).toContain("whatever the description says they wear elsewhere");
  });

  it("has no clothing instruction for a person drawn without reference images", () => {
    expect(inputs("s02", 0).prompt).not.toContain("Dress them exactly as in those images");
  });

  it("opens with the house style block: full bleed, no drawn border (testing: some panels came back framed)", () => {
    const p = inputs("s01").prompt;
    expect(p.startsWith("STYLE (the same in every panel")).toBe(true);
    expect(p).toContain("Framing: full bleed");
    expect(p).toContain("No drawn border, frame line, margin, paper edge, tape or vignette");
  });

  it("names the house style image, sent after the people's views, as style only", () => {
    expect(inputs("s06").prompt).toContain("Reference image 9 shows the drawing style only");
    expect(inputs("s09").prompt).toContain("Reference image 1 shows the drawing style only");
    expect(inputs("s09").prompt).toContain("never copy its room, furniture, objects or layout");
  });

  it("keeps one reference slot for the house style image", () => {
    expect(panelReferenceCap(images)).toBe(images.get(PANEL_MODEL_ID)!.maxReferenceImages! - 1);
  });

  it("prices the house style image in, so the cost shown is what is reserved", () => {
    expect(estimatePanelCredits(images, seededPrice(PRICED), 8, "9:16", S, PRICED)).toBe(estimateAvatarImageCredits(images, seededPrice(PRICED), { modelId: PRICED, aspect: "9:16", referenceCount: 9 }, S));
  });

  it("draws the setting, the kit, the sketch style, and never any text or brand", () => {
    const p = inputs("s03").prompt;
    expect(p).toContain("marker-and-wash sketch");
    expect(p).toContain("Regional kit (Tamil Nadu)");
    expect(p).toContain("Iron tawa, kolam");
    expect(p).toContain("Chennai flat with a Golu");
    expect(p).toContain("Never draw any text, letters, numbers, logos, brand names");
  });

  it("never carries the shot's VO or on-screen text into the prompt", () => {
    const p = inputs("s01").prompt;
    expect(p).not.toContain("Golu starts today.");
  });

  // D458 — the reel's setting gives the place and light; its camera note is not every panel's.
  it("reads the reel's setting for its place and light, not its camera note", () => {
    const p = inputs("s03").prompt;
    expect(p).toMatch(/The reel's setting \(take its place and light only; an object it lists appears only when this shot's action uses it, and a camera note in it is only for the shot it describes\)/);
    expect(p).not.toMatch(/Setting and camera for the whole reel/);
  });

  // D462 — the setting's and the kit's props and food stayed out of panels that do not use them.
  it("draws only what the shot names, framed for its action", () => {
    const p = inputs("s03").prompt;
    expect(p).toContain(PANEL_ONLY_WHAT_THE_SHOT_NAMES_CLAUSE);
    expect(p).toContain(PANEL_FRAMING_CLAUSE);
    expect(p).toContain("its food and objects appear only when this shot's action uses them");
    expect(p).not.toContain("Use what fits this shot");
  });

  it("draws nobody on a B-roll shot, with no references", () => {
    const s09 = inputs("s09");
    expect(s09.references).toEqual([]);
    expect(s09.prompt).toContain("Nobody is on screen");
    expect(s09.prompt).not.toContain("reference images show");
  });

  // D457 — a review card or claim card is added by hand after generation: no blank box for it.
  it("leaves only the pack blank, and draws a card's scene without the card (spec §6.3, D457)", () => {
    expect(blankAreas(shot("s08"))).toEqual([]);
    expect(blankAreas(shot("s13"))).toEqual(["pack"]);
    expect(blankAreas(shot("s14"))).toEqual(["pack"]);
    expect(blankAreas(shot("s03"))).toEqual([]);
    expect(inputs("s08").prompt).not.toMatch(/blank rectangle/);
    expect(inputs("s08").prompt).toContain(PANEL_NO_GRAPHICS_CLAUSE);
    expect(inputs("s03").prompt).not.toContain(PANEL_NO_GRAPHICS_CLAUSE);
    expect(inputs("s14").prompt).toContain("Draw the product's pack plain, in its own shape, with no printing at all");
  });

  it("waits for each on-screen person who has no avatar ready, but not on B-roll", () => {
    const unlinked = reel01Doc();
    expect(inputs("s06", undefined, new Map(), unlinked).waitingFor).toEqual(["Meenakshi", "Meenakshi's husband"]);
    expect(inputs("s03", undefined, new Map(), unlinked).waitingFor).toEqual([]);
    const noViews = avatarMap(readyAvatar(MEENAKSHI_AVATAR, "meenakshi", { sheetViews: null }), readyAvatar(HUSBAND_AVATAR, "husband"));
    expect(inputs("s06", undefined, noViews).waitingFor).toEqual(["Meenakshi"]);
  });

  it("records each on-screen person's avatar and face, for out-of-date checks", () => {
    const faces = inputs("s06").faces;
    expect(Object.keys(faces)).toEqual(["meenakshi", "husband"]);
    expect(faces.meenakshi.avatarId).toBe(MEENAKSHI_AVATAR);
  });

  it("uses the script's aspect when the model takes it, else 9:16", () => {
    expect(panelAspect(doc)).toBe("9:16");
    expect(panelAspect({ ...doc, header: { ...doc.header, aspect: "4:5" } })).toBe("9:16");
    expect(panelAspect({ ...doc, header: { ...doc.header, aspect: "16:9" } })).toBe("16:9");
  });

  it("prices a panel like any image of its model, by its reference count", () => {
    expect(estimatePanelCredits(images, seededPrice(PRICED), 8, "9:16", S, PRICED)).toBeGreaterThan(0);
  });

  it("is null before a price is known", () => {
    expect(estimatePanelCredits(images, null, 0, "9:16", S)).toBeNull();
  });
});

describe("the panel model (D424, D631: Nano Banana 3 by default, changeable under Advanced)", () => {
  it("draws with Nano Banana 3 unless another is chosen, from OpenAI or Gemini only", () => {
    expect(PANEL_MODEL_ID).toBe("gemini:gemini-nano-banana-3");
    expect(panelModelIds(images)).toContain(PANEL_MODEL_ID);
    expect(panelModelIds(images)).toContain("openai:gpt-image-2");
    expect(panelModelIds(images).some((id) => id.startsWith("seedream:"))).toBe(false);
    expect(isPanelModel(images, "seedream:seedream-5-0-lite")).toBe(false);
  });

  it("panelReferenceCap reads the catalog's maxReferenceImages, less the style slot", () => {
    const c = seededModelCatalog();
    const id = "gemini:gemini-nano-banana-2.1";
    const row = c.models.find((m) => m.id === id)!;
    const five = imageModelsFrom(withModel(c, id, { capabilities: { ...row.capabilities, maxReferenceImages: 5 } }));
    expect(panelReferenceCap(five, id)).toBe(4);
    expect(panelReferenceCap(five, "nope:nope")).toBe(0);
  });

  it("offers live OpenAI and Gemini models, and a hidden one only to its own panel", () => {
    const id = "gemini:gemini-nano-banana-2.1";
    const hidden = imageModelsFrom(withModel(seededModelCatalog(), id, { status: "hidden" }));
    expect(panelModelIds(hidden)).not.toContain(id);
    expect(panelModelIds(hidden, id)).toContain(id);
    expect(panelModelIds(hidden).every((m) => /^(openai|gemini):/.test(m))).toBe(true);
    expect(panelModelIds(hidden)).not.toContain("openai:gpt-image-1");
    expect(isPanelModel(hidden, id)).toBe(false);
    expect(isPanelModel(hidden, id, id)).toBe(true);
  });

  it("sizes the reference cap and the price to the chosen model", () => {
    const nb2 = "gemini:gemini-3.1-flash-image";
    expect(panelReferenceCap(images, nb2)).toBe(images.get(nb2)!.maxReferenceImages! - 1);
    expect(estimatePanelCredits(images, seededPrice(nb2), 8, "9:16", S, nb2)).toBe(estimateAvatarImageCredits(images, seededPrice(nb2), { modelId: nb2, aspect: "9:16", referenceCount: 9 }, S));
  });
});

// D449 — phase 2 of D446: a panel is drawn in the shot's own location, with its real products.
describe("panels with the script's products and locations", () => {
  const withAssets = (over: (d: ScriptDoc) => void = () => {}): ScriptDoc => {
    const d: ScriptDoc = {
      ...structuredClone(doc),
      products: [
        { id: "pouch", name: "Brandname flour pouch", images: [
          { url: "https://x/pouch-front.png", source: "upload" }, { url: "https://x/pouch-back.png", source: "upload" },
        ] },
        { id: "jar", name: "Brandname jar", images: [] },
      ],
      locations: [{ id: "kitchen", name: "Home kitchen", description: "Teal walls, a wooden counter.", image: { url: "https://x/kitchen.png", source: "plate" } }],
    };
    d.shots = d.shots.map((s) => (s.id === "s06" ? { ...s, products: ["pouch", "jar"], location: "kitchen" } : s));
    over(d);
    return d;
  };

  it("sends faces first, then the place and the product, then other views and angles", () => {
    const s06 = inputs("s06", panelReferenceCap(images), avatars, withAssets());
    expect(s06.references.map(refLabel)).toEqual([
      "meenakshi:front", "husband:front", "location:kitchen", "product:pouch",
      "meenakshi:left", "meenakshi:right", "meenakshi:back", "husband:left", "husband:right", "husband:back",
      "product:pouch",
    ]);
  });

  it("keeps the place and the product's main picture before other views when the cap is short", () => {
    const s06 = inputs("s06", 5, avatars, withAssets());
    expect(s06.references.map(refLabel)).toEqual(["meenakshi:front", "husband:front", "location:kitchen", "product:pouch", "meenakshi:left"]);
  });

  it("tells the model the place and the products by reference number, and blanks only a product with no picture", () => {
    const { prompt } = inputs("s06", panelReferenceCap(images), avatars, withAssets());
    expect(prompt).toContain("The shot is set in Home kitchen: reference image 3 shows this exact place, empty.");
    expect(prompt).toContain("- Brandname flour pouch: reference images 4 and 11 show it. Draw exactly this product");
    expect(prompt).toContain(PANEL_ONE_PRODUCT_CLAUSE);
    expect(prompt).toContain("- Brandname jar: no picture of it yet. Draw a plain version of what it is, with no logo, label or printing");
    expect(prompt).toContain("The products in the reference images keep their packaging exactly as pictured");
    expect(prompt).not.toContain("Every container, jar, packet and box is plain and unlabelled.\n");
  });

  it("names a location with no plate in words", () => {
    const d = withAssets((x) => { x.locations[0].image = null; });
    const { prompt, references } = inputs("s06", panelReferenceCap(images), avatars, d);
    expect(references.some((r) => "asset" in r && r.asset === "location")).toBe(false);
    expect(prompt).toContain("The shot is set in Home kitchen: Teal walls, a wooden counter.");
  });

  it("goes out of date when the shot's place or product pictures change, and not before they exist", () => {
    const before = shotKey(doc, shot("s06"));
    expect(shotKey(reel01Doc(), reel01Doc().shots.find((s) => s.id === "s06")!)).toBe(before);
    const a = withAssets();
    const b = withAssets((x) => { x.products[0].images = [{ url: "https://x/new.png", source: "upload" }]; });
    const c = withAssets((x) => { x.locations[0].image = null; });
    const key = (d: ScriptDoc) => shotKey(d, d.shots.find((s) => s.id === "s06")!);
    expect(new Set([before, key(a), key(b), key(c)]).size).toBe(4);
  });
});

// D627 — a person's character sheet goes with their front face; the separate views only without one.
describe("the character sheet with the front (D627)", () => {
  const sheet = (prefix: string) => ({ ...makeAvatar().front!, url: `https://storage.googleapis.com/b/${prefix}-sheet.png` });
  const withSheets = avatarMap(
    readyAvatar(MEENAKSHI_AVATAR, "meenakshi", { sheet: sheet("meenakshi") }),
    readyAvatar(HUSBAND_AVATAR, "husband", { sheet: sheet("husband") }),
  );
  it("sends each person's front, then their sheet, and names the sheet in the prompt", () => {
    const s06 = inputs("s06", panelReferenceCap(images), withSheets);
    expect(s06.references.map((r) => r.url)).toEqual([
      "https://storage.googleapis.com/b/meenakshi-front.png",
      "https://storage.googleapis.com/b/husband-front.png",
      "https://storage.googleapis.com/b/meenakshi-sheet.png",
      "https://storage.googleapis.com/b/husband-sheet.png",
    ]);
    expect(s06.prompt).toContain("Reference images 1 (front), 3 (character sheet) show this person.");
  });
  it("falls back to the separate views when the sheet is out of date", () => {
    const stale = avatarMap(
      readyAvatar(MEENAKSHI_AVATAR, "meenakshi", { sheet: sheet("meenakshi"), sheetStale: true }),
      readyAvatar(HUSBAND_AVATAR, "husband"),
    );
    expect(inputs("s06", panelReferenceCap(images), stale).references.some((r) => r.url.endsWith("meenakshi-sheet.png"))).toBe(false);
  });
});
