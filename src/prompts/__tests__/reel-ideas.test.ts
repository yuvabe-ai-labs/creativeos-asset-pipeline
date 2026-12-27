import { describe, expect, it } from "vitest";
import { night, product, skin } from "@/lib/reels/__tests__/fixtures";
import { REEL_IDEAS_SYSTEM, buildIdeasUser, rawIdeasSchema, reelIdeasPrompt } from "../reel-ideas";

const user = buildIdeasUser({
  category: skin, concept: night, product, stories: ["My sister before her wedding"], count: 4,
  avoid: [[{ key: "who", name: "Who", value: "Who 2" }, { key: "concern", name: "Concern", value: "Concern 2" }]],
});

describe("the ideas prompt", () => {
  it("gives the model the concept's shots, the product's answers, what it may say, the rules and the stories", () => {
    for (const claim of product.details.maySay.values) expect(user).toContain(claim.value);
    for (const rule of skin.rules) expect(user).toContain(rule);
    for (const beat of night.beats) expect(user).toContain(beat.begins);
    expect(user).toContain("Who 1");
    expect(user).toContain("My sister before her wedding");
    expect(user).toContain("Who 2");
    expect(user).toContain("4 ideas");
  });
  it("never mentions the brand", () => {
    expect(user.toLowerCase()).not.toContain("brand");
    expect(REEL_IDEAS_SYSTEM.toLowerCase()).not.toContain("brand");
  });
  it("tells the model to name a rule it cannot follow in the rule's own words", () => {
    expect(REEL_IDEAS_SYSTEM).toContain("breaks");
    expect(REEL_IDEAS_SYSTEM).toContain("exact");
  });
  it("accepts the shape it asks for", () => {
    const idea = { title: "t", premise: "She wants x, but y, so z.", angle: [{ key: "who", value: "v" }], place: "p", story: "", breaks: "", shots: [{ happens: "h", framing: "f", movement: "m", product: "p" }] };
    expect(rawIdeasSchema.parse({ ideas: [idea] }).ideas).toHaveLength(1);
    expect(reelIdeasPrompt).toEqual({ id: "reel-ideas", version: "1.2.0", model: "gemini-3.8-flash" });
  });

  it("asks for a small story about one person, said in one sentence (D720)", () => {
    for (const part of [
      "Every idea is a small story about one person, told in pictures.",
      "The person wants something, and something is in the way.",
      'premise: the whole idea in one sentence built on "but" and "so"',
      "The product is the answer, not the opening.",
      "One promise:",
      "A change that can be seen:",
      "End on the result in the person's life",
    ]) expect(REEL_IDEAS_SYSTEM).toContain(part);
    expect(rawIdeasSchema.shape.ideas.element.shape.premise).toBeDefined();
  });

  it("puts the concept before a rule: its shot order is never a broken rule (D718)", () => {
    expect(REEL_IDEAS_SYSTEM).toContain("The concept comes first: the order of its shots and each shot's job are never a broken rule");
    expect(REEL_IDEAS_SYSTEM).toContain("A rule applies only to what you write inside a shot.");
  });
});
