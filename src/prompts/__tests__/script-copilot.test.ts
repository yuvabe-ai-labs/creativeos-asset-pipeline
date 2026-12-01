import { describe, it, expect } from "vitest";
import { scriptCopilotPrompt } from "../script-copilot";
import { clientTermsIn } from "@/lib/scripts/copilot/client-terms";
import reel06 from "@/lib/scripts/fixtures/reel-06.json";
import { scriptDocSchema } from "@/lib/scripts/schema";
import { fillToFinal } from "@/lib/scripts/copilot/fill-to-final";
import { EMPTY_NOTES } from "@/lib/scripts/copilot/schema";

const SAFETY_LINE = "Follow the client's compliance rules in its KB. Never make up a testimonial, a number or a claim the KB doesn't give.";
const allText = [scriptCopilotPrompt.rules, ...Object.values(scriptCopilotPrompt.tasks)].join("\n");

describe("the script copilot's shared instructions", () => {
  it("name no client, product, food, festival or one client's reel formula (brand-neutral spec §2.1)", () => {
    expect(clientTermsIn(allText)).toEqual([]);
  });

  it("keep the one shared safety line, word for word", () => {
    expect(scriptCopilotPrompt.rules).toContain(SAFETY_LINE);
  });

  it("lets the script and brief win over an older message in the conversation", () => {
    expect(scriptCopilotPrompt.rules).toContain("When the conversation so far and the script or brief disagree, the script and brief win.");
  });

  // D447 — the copilot names products and places and sets each shot's picks, never their pictures.
  it("asks for products and locations in the draft, the import and the edits, never their pictures", () => {
    const { draft, edit, import: imp } = scriptCopilotPrompt.tasks;
    for (const t of [draft, imp]) {
      expect(t).toMatch(/products/);
      expect(t).toMatch(/locations/);
    }
    for (const o of ["add_product", "update_product", "remove_product", "add_location", "update_location", "remove_location"]) {
      expect(edit).toContain(o);
    }
    expect(draft).toMatch(/You never add pictures/);
    expect(edit).toMatch(/Never set or describe pictures/);
  });

  // D447 — the user saw "ordinary pair of slippers", the brand alone and "coffee" as a place.
  it("names products as sold and places as places, the same way in the draft, the import and the edits", () => {
    const { draft, edit, import: imp } = scriptCopilotPrompt.tasks;
    for (const t of [draft, edit, imp]) {
      expect(t).toMatch(/Never the brand on its own, never a competitor's product, and never an ordinary prop/);
      expect(t).toMatch(/Name a product the way the client sells it/);
      expect(t).toMatch(/Name a location as the place/);
      expect(t).toMatch(/Shots in the same place share one location/);
      // D467 — Muthoot Finance: a gold loan became a product needing a picture, and the logo card a location.
      expect(t).toMatch(/A service is never a product \(a loan, insurance/);
      expect(t).toMatch(/a shot that is only a graphic \(a logo end card/);
      // D468 — PharmEasy: the app became a product, and "Mobile Screen" a location.
      expect(t).toMatch(/an app or a website and what it does/);
      expect(t).toMatch(/a shot that is only a screen \(a screen recording/);
      // D470 — across every brand on staging: "Neutral Void", "Warm ivory background" and
      // "Ecommerce Set" became places; a gift box and a delivery box are what a picture is for;
      // shades came out as "more buff", without the brand.
      expect(t).toMatch(/A location is a real place people could be in\./);
      expect(t).toMatch(/a plain backdrop \(a colour, a studio sweep, a product shown on a background, a packshot or e-commerce set\)/);
      expect(t).toMatch(/Its location is "", it adds no location, and its visual says the backdrop\. A screen-only shot picks no product\./);
      expect(t).toMatch(/carries the brand's own fixed look is a product too[^.]*: its packaging, a gift or delivery box, a branded card, bag or uniform\. The service behind it is not\./);
      expect(t).toMatch(/Variants the reel shows apart \(shades, flavours, colours, sizes\) are one product each, each named in full/);
    }
  });

  it("is version 14", () => {
    expect(scriptCopilotPrompt.version).toBe(14);
  });

  // D612, D613 — the copilot asked for the post date and offered chips for the purpose and the setting,
  // while its own reply asked a third thing. Now it proposes answers by open item and asks nothing.
  it("has the edit and draft calls propose answers by open item, with dates for a post date (D613)", () => {
    const { edit, draft } = scriptCopilotPrompt.tasks;
    expect(edit).toContain('answers: for up to three of the first items under "Still open before Final" that your operations leave open, in order');
    expect(draft).toContain("answers: for up to three of the first things your draft leaves empty, reading the script from the top, in order");
    for (const task of [edit, draft]) {
      expect(task).toContain('two dates within the seven days after Today that suit the occasion, each written like "Thu 3 Dec"');
      expect(task).toContain("[] when nothing is left open.");
      expect(task).toContain("Ask no question in your own words: the open items are asked under your reply.");
      expect(task).toContain("Here: edits they might ask for next.");
    }
  });

  // The draft call cannot see the open list, so it is told the names an item can have.
  it("names the draft's items as the open list labels them", () => {
    const doc = scriptDocSchema.parse({ ...reel06, header: { ...reel06.header, region: "", postDate: "", aspect: "", targetLength: "", production: "" }, context: { purpose: "", settingAndCamera: "", disclaimers: "", watchOuts: [] } });
    for (const item of fillToFinal(doc, EMPTY_NOTES)) expect(scriptCopilotPrompt.tasks.draft).toContain(`"${item.label}"`);
  });

  it("commit each angle to a product moment and proof", () => {
    const angles = scriptCopilotPrompt.tasks.angles;
    expect(angles).toContain("productMoment");
    expect(angles).toContain("proof");
    expect(angles).not.toContain("mealMoment");
  });

  it("asks for no review by default: reviews were one client's need (D464)", () => {
    const all = [scriptCopilotPrompt.rules, ...Object.values(scriptCopilotPrompt.tasks)].join("\n");
    expect(all).not.toMatch(/review/i);
    expect(scriptCopilotPrompt.rules).toContain("Never make up a testimonial");
  });

  // Final review (spec §6): a client with no KB and no signals is still offered occasions.
  it("offer calendar occasions when there is no brand KB or market signal to draw on", () => {
    expect(scriptCopilotPrompt.tasks.extract).toContain("With no brand KB and no market signals, suggest occasions coming up in the calendar.");
  });

  it("ask every writing step for brand-aware suggestions", () => {
    for (const task of ["extract", "angles", "card", "draft", "edit"] as const) {
      expect(scriptCopilotPrompt.tasks[task]).toContain("suggestions:");
    }
  });
});

// D458 — Reel 07's S4 stirred the flour in with no product picked: only shots showing the pack got it.
describe("the script copilot's product picks (D458)", () => {
  it("picks a product a shot uses or names, not only one whose pack shows", () => {
    for (const task of [scriptCopilotPrompt.tasks.draft, scriptCopilotPrompt.tasks.import]) {
      expect(task).toMatch(/products it shows, uses or names in its visual or its vo/);
    }
    expect(scriptCopilotPrompt.rules + scriptCopilotPrompt.tasks.draft).toMatch(/A shot that uses the product without showing the pack still picks it/);
  });
});

describe("the script copilot's card and draft prompts", () => {
  it("gives the card its exact short labels, so no instruction leaks into a label", () => {
    expect(scriptCopilotPrompt.tasks.card).toContain(
      'Use exactly these labels, in this order where they apply: "Format", "Post date", "Occasion", "Region", "Setting", "Product moment", "Proof", "Disclaimers".',
    );
    expect(scriptCopilotPrompt.tasks.card).not.toMatch(/Disclaimers \(which apply/);
  });

  it("lists the beats on the card, and the draft follows them", () => {
    expect(scriptCopilotPrompt.tasks.card).toContain("beats:");
    expect(scriptCopilotPrompt.tasks.draft).toContain("Follow the beats on the confirmed card, in order");
  });

  it("names disclaimers by what they say, never by a house code, on the card and in the draft", () => {
    for (const prompt of [scriptCopilotPrompt.tasks.card, scriptCopilotPrompt.tasks.draft]) {
      expect(prompt).toMatch(/never by a code such as "D1"/);
    }
  });
});
