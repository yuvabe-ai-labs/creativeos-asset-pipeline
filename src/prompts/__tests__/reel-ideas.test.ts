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
    expect(reelIdeasPrompt).toEqual({ id: "reel-ideas", version: "1.5.1", model: "gemini-3.8-flash" });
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

  it("makes the last shot pay off the first, with the change in the person and no invented result (D722)", () => {
    for (const part of [
      'The part after "so" never stops at using the product',
      "The last shot pays off the first, with one small action.",
      "No new place, no new people, no time passing, no second scene.",
      "is not an ending.",
      "The change is then in the person, never in the mark",
      "Never open on a trouble the ending leaves exactly as it was",
    ]) expect(REEL_IDEAS_SYSTEM).toContain(part);
  });

  it("gives each shot's What happens, and nothing for a shot saved without one", () => {
    const concept = { ...night, beats: [{ ...night.beats[0], happens: "She presses the pump twice." }, ...night.beats.slice(1).map((b) => ({ ...b, happens: "" }))] };
    const lines = buildIdeasUser({ category: skin, concept, product, stories: [], avoid: [], count: 1 }).split("\n");
    expect(lines.find((l) => l.startsWith("1. "))).toContain(` — job: ${night.beats[0].job} | what happens: She presses the pump twice. | begins: `);
    expect(lines.find((l) => l.startsWith("2. "))).toContain(` — job: ${night.beats[1].job} | begins: `);
    expect(lines.filter((l) => l.includes("what happens:"))).toHaveLength(1);
  });

  it("keeps a shot's action, and lets the concept's ending win over the idea's own closing action", () => {
    for (const part of [
      'When a shot comes with "what happens", that is the shot.',
      "Write happens as that same action for this product: the same thing done the same way, the same look and where the eyes go, the same place in the story.",
      "Change only the person, the place and the product, and what this product's real use needs. Apart from that, add no action the line does not have, and leave none out. Two sentences at most: a shot runs a second or two.",
      'A shot\'s "what happens" was written from that example too: keep its action, its look and its place in the story, never the example\'s kind of product, its pack or its way of using it.',
      "The concept's ending wins.",
      "The closing action asked for above is only for a last shot that comes without one.",
      'Where a story rule above and a shot\'s "what happens" disagree, the shot wins.',
    ]) expect(REEL_IDEAS_SYSTEM).toContain(part);
  });

  it("puts the concept before a rule: its shot order is never a broken rule (D718)", () => {
    expect(REEL_IDEAS_SYSTEM).toContain("The concept comes first: the order of its shots and each shot's job are never a broken rule");
    expect(REEL_IDEAS_SYSTEM).toContain("A rule applies only to what you write inside a shot.");
  });
});

describe("the ideas prompt writes each shot for how this product is really used (D748)", () => {
  it("says the example was filmed with another product, and that this product's real use wins", () => {
    for (const part of [
      "The concept's example was filmed with another product.",
      "Write every shot for how this product is really used",
      "A product that is washed off is wetted, worked in and rinsed off, never left on the skin",
      "Never carry over a word of the example that names another kind of product",
      "Read a shot's job for its place in the story",
      "place: name one place that fits the moment of use in the angle and has what the product's use needs",
    ]) expect(REEL_IDEAS_SYSTEM).toContain(part);
  });
  it("marks each shot's example as another product's", () => {
    expect(user).toContain("in the example, filmed with another product:");
  });
});
