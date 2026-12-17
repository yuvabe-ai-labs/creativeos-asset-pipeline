import { describe, it, expect } from "vitest";
import {
  AVATAR_BRIEF_SYSTEM, avatarBriefSchema, briefToFront, buildAvatarBriefUser, buildAvatarSheetPrompt, fallbackFront,
  SHEET_ORDER, type AvatarBrief,
} from "../avatar-character";
import { AVATAR_DESCRIPTION_MAX, AVATAR_VIEWS } from "@/lib/avatars/constants";

// The cast description that drew a man as a woman on staging (21 Oct 2026).
const rajan = {
  name: "Rajan",
  description: "Her husband Rajan, 58, in a white mundu and shirt, behind her. Warm, a little teasing, English with a Malayalam lilt.",
  setting: "Kerala",
  instructions: "",
};

const brief: AvatarBrief = {
  gender: "Male", age: "55+", ageYears: "58", ethnicity: "South Asian",
  appearance: "Medium build, warm brown skin, short greying hair, a neat moustache.",
  wardrobe: "A white cotton shirt over a white mundu with a thin gold border, brown leather sandals.",
  markers: "",
  family: [],
};

describe("the character brief (D395)", () => {
  it("tells the model the instructions win and other people's pronouns are not this person", () => {
    expect(AVATAR_BRIEF_SYSTEM).toMatch(/instructions override the script/);
    expect(AVATAR_BRIEF_SYSTEM).toMatch(/"her husband"/);
    expect(AVATAR_BRIEF_SYSTEM).toMatch(/Leave out voice, accent, personality words/);
  });

  // D459 — staging: Chupps leads drawn Black and White, a 9-year-old briefed as a woman, a group
  // made one teen, and "muted" placeholder outfits while the shots named the styling.
  it("casts from the whole reel and the brand, with real people and specific clothes", () => {
    expect(AVATAR_BRIEF_SYSTEM).toMatch(/Read the whole reel, not only the cast line/);
    expect(AVATAR_BRIEF_SYSTEM).toMatch(/A skin-tone word alone never decides ethnicity/);
    expect(AVATAR_BRIEF_SYSTEM).toMatch(/A real person, never a model or a stock photo/);
    expect(AVATAR_BRIEF_SYSTEM).toMatch(/never a placeholder such as "simple", "muted"/);
    expect(AVATAR_BRIEF_SYSTEM).toMatch(/When the entry is a group/);
    expect(AVATAR_BRIEF_SYSTEM).toMatch(/A child is a child/);
  });

  it("sends the shots, the place and the brand under their own headings", () => {
    const user = buildAvatarBriefUser({ ...rajan, shots: ["He pours the tea.", "He laughs at the table."], place: "A Kochi home, morning", brand: "Brandname\nHuman casting: real families" });
    expect(user).toContain("## The shots they appear in\n1. He pours the tea.\n2. He laughs at the table.");
    expect(user).toContain("## The reel's place\nA Kochi home, morning");
    expect(user).toContain("## The brand and who it casts\nBrandname\nHuman casting: real families");
  });

  it("briefs a child as a child, with no adult age chip", () => {
    const front = briefToFront({ ...brief, gender: "Female", age: "Under 18", ageYears: "9" });
    expect(front.description.startsWith("A 9-year-old South Asian girl.")).toBe(true);
    expect(front.attributes).toEqual({ gender: "Female", ethnicity: "South Asian" });
  });

  it("sends every part of the context under its own heading, the instructions marked as winning", () => {
    const user = buildAvatarBriefUser({ ...rajan, instructions: "Clean-shaven" });
    expect(user).toContain("## Name\nRajan");
    expect(user).toContain(`## How the script describes them\n${rajan.description}`);
    expect(user).toContain("## Where the script is set\nKerala");
    expect(user).toContain("## The operator's instructions (these win)\nClean-shaven");
    expect(buildAvatarBriefUser(rajan)).toContain("(these win)\n(none)");
  });

  it("only accepts the Studio's own attribute values", () => {
    expect(avatarBriefSchema.safeParse(brief).success).toBe(true);
    expect(avatarBriefSchema.safeParse({ ...brief, gender: "Man" }).success).toBe(false);
  });

  it("restates the person on their own, the gender first, with no trace of anyone else", () => {
    const front = briefToFront(brief);
    expect(front.description.startsWith("A 58-year-old South Asian man.")).toBe(true);
    expect(front.description).not.toMatch(/\bher\b|husband|behind/i);
    expect(front.attributes).toEqual({ gender: "Male", age: "55+", ethnicity: "South Asian" });
  });

  it("stays within what the front route takes", () => {
    expect(briefToFront({ ...brief, wardrobe: "x".repeat(3000) }).description).toHaveLength(AVATAR_DESCRIPTION_MAX);
  });

  it("falls back to the operator's words first, so they still win, and claims no attributes", () => {
    const front = fallbackFront({ ...rajan, instructions: "A man, 58, clean-shaven" });
    expect(front.description.startsWith("A man, 58, clean-shaven Her husband Rajan")).toBe(true);
    expect(front.attributes).toEqual({});
    expect(fallbackFront({ ...rajan, description: "" }).description).toBe("Rajan");
  });
});

describe("the turnaround sheet (D395)", () => {
  const prompt = buildAvatarSheetPrompt();

  // D462 — the front is cut at the waist; its description says how the rest is worn.
  it("carries the front's description so every view wears the outfit the same way", () => {
    const described = buildAvatarSheetPrompt("A shirt worn untucked. Black slip-on sandals.");
    expect(described).toContain("The person as described when the reference image was made: A shirt worn untucked. Black slip-on sandals.");
    expect(described).toContain("the back view too (tucked or untucked, sleeves, drape, footwear)");
    expect(prompt).not.toContain("as described when the reference image was made");
  });

  // D650 — the operator's optional direction for the views.
  it("adds the operator's direction when given, and nothing when it is blank", () => {
    const directed = buildAvatarSheetPrompt(undefined, "  Hands clasped in front.  ");
    expect(directed).toContain("Direction for these views: Hands clasped in front. Follow it in every view");
    expect(directed.indexOf("Direction for these views")).toBeLessThan(directed.indexOf("Exactly four figures"));
    expect(buildAvatarSheetPrompt(undefined, "   ")).toBe(prompt);
    expect(buildAvatarSheetPrompt(undefined, undefined)).toBe(prompt);
  });

  it("asks for all four views in one image, in the order the route cuts them", () => {
    expect(SHEET_ORDER).toEqual(AVATAR_VIEWS);
    expect(prompt).toContain("turnaround sheet");
    expect(prompt).toContain("single row, in one wide image");
    expect(prompt.indexOf("1. Front view")).toBeLessThan(prompt.indexOf("2. Left profile"));
    expect(prompt.indexOf("2. Left profile")).toBeLessThan(prompt.indexOf("3. Right profile"));
    expect(prompt.indexOf("3. Right profile")).toBeLessThan(prompt.indexOf("4. Back view"));
  });

  it("states which edge each profile faces, so the two never face the same way (D339)", () => {
    expect(prompt).toContain("nose points to the LEFT edge");
    expect(prompt).toContain("nose points to the RIGHT edge");
  });

  it("lays the figures out so they can be cut apart: own quarter, gaps, no shadows joining them", () => {
    expect(prompt).toContain("centred in its own quarter");
    expect(prompt).toContain("no figure overlaps or touches another");
    expect(prompt).toContain("no cast shadows");
    expect(prompt).toContain("no dividing lines");
  });

  it("holds the person the same, head to toe, in every view", () => {
    expect(prompt).toContain("same person as the reference image");
    expect(prompt).toContain("head to toe");
    expect(prompt).toContain("identity markers");
    expect(prompt).toContain("no text");
  });
});

// D471 — staging: a parent and their child came out looking unrelated, each briefed alone.
describe("a blood relative in the reel (D471)", () => {
  it("names the family, gives the family's look, and keeps a spouse or friend to the region", () => {
    expect(AVATAR_BRIEF_SYSTEM).toMatch(/11. Family./);
    expect(AVATAR_BRIEF_SYSTEM).toMatch(/a parent, child, sibling, grandparent or grandchild/);
    expect(AVATAR_BRIEF_SYSTEM).toMatch(/the same ethnicity, a matching skin tone and the features a family shares/);
    expect(AVATAR_BRIEF_SYSTEM).toMatch(/A spouse, an in-law, a friend or a colleague is not a blood relative: they share only the region/);
    expect(avatarBriefSchema.safeParse({ ...brief, family: [{ castId: "son", relation: "son" }] }).success).toBe(true);
  });

  it("lists the other people with their ids, and an already-made relative's look", () => {
    const user = buildAvatarBriefUser({
      ...rajan,
      others: [
        { id: "son", name: "Son", description: "son at a desk in another city" },
        { id: "mother", name: "Mother", description: "mother in the kitchen", look: "A 55-year-old South Asian woman, round face." },
      ],
    });
    expect(user).toContain("## The other people in the reel");
    expect(user).toContain('- id "son": Son. son at a desk in another city');
    expect(user).toContain('- id "mother": Mother. mother in the kitchen Already made, and looks like this: A 55-year-old South Asian woman, round face.');
  });
});
