import { describe, expect, it } from "vitest";
import type { RawIdeas } from "@/prompts/reel-ideas";
import { details, night, product, skin } from "../../__tests__/fixtures";
import { cleanIdeas } from "../clean";
import type { IdeasInput } from "../types";

const input = (over: Partial<IdeasInput> = {}): IdeasInput => ({
  category: skin, concept: night, product: { ...product, details: details({ who: 3, concern: 3, moment: 3 }) }, stories: [], avoid: [], count: 5, ...over,
});
const shots = (n = 6) => Array.from({ length: n }, (_, i) => ({ happens: `Happens ${i + 1}`, framing: `F ${i + 1}`, movement: `M ${i + 1}`, product: `P ${i + 1}` }));
type RawIdea = RawIdeas["ideas"][number];
const raw = (n: number, over: Partial<RawIdea> = {}): RawIdea => ({
  title: `Idea ${n}`, premise: "", place: "Bathroom mirror", story: "", breaks: "", shots: shots(),
  angle: [{ key: "who", value: `who ${n} ` }, { key: "concern", value: `CONCERN ${n}` }, { key: "moment_of_use", value: `Moment ${n}` }],
  ...over,
});
let n = 0;
const newId = () => `id-${++n}`;
const clean = (ideas: RawIdea[], over: Partial<IdeasInput> = {}) => cleanIdeas({ ideas }, input(over), newId);

describe("cleanIdeas", () => {
  it("keeps the idea's story in one sentence, trimmed and never longer than 300 characters (D720)", () => {
    expect(clean([raw(1, { premise: "  She is outside all day, but every sunscreen leaves her face white, so she had stopped wearing one, until this.  " })])[0].premise).toBe("She is outside all day, but every sunscreen leaves her face white, so she had stopped wearing one, until this.");
    expect(clean([raw(1, { premise: "x".repeat(400) })])[0].premise).toHaveLength(300);
    expect(clean([raw(1)])[0].premise).toBe("");
  });
  it("drops an idea whose angle is not one of the product's answers", () => {
    const out = clean([raw(1), raw(2, { angle: [{ key: "who", value: "astronaut" }, { key: "concern", value: "Concern 2" }, { key: "moment_of_use", value: "Moment 2" }] })]);
    expect(out.map((i) => i.title)).toEqual(["Idea 1"]);
  });
  it("drops an idea that leaves an angle detail out", () => {
    expect(clean([raw(1, { angle: [{ key: "who", value: "Who 1" }] })])).toEqual([]);
  });
  it("drops an idea with a different number of shots than the concept", () => {
    expect(clean([raw(1, { shots: shots(5) }), raw(2)]).map((i) => i.title)).toEqual(["Idea 2"]);
  });
  it("drops a second idea with the same angle, and one that repeats an angle in avoid", () => {
    const taken = [{ key: "concern", name: "Concern", value: "Concern 3" }, { key: "moment_of_use", name: "Moment of use", value: "Moment 3" }, { key: "who", name: "Who", value: "Who 3" }];
    const out = clean([raw(1), raw(1, { title: "Same angle" }), raw(3)], { avoid: [taken] });
    expect(out.map((i) => i.title)).toEqual(["Idea 1"]);
  });
  it("drops an idea the model says breaks a rule it does not quote: it is never shown as one that can be made", () => {
    const rule = skin.rules[0];
    const out = clean([raw(1, { breaks: "Something the model made up" }), raw(2, { breaks: rule.slice(0, Math.max(12, rule.length - 6)) }), raw(3, { breaks: "none" }), raw(1, { title: "Idea 4", breaks: " N/A " })]);
    expect(out.map((i) => [i.title, i.breaks])).toEqual([["Idea 2", rule], ["Idea 3", null], ["Idea 4", null]]);
  });
  it("keeps the rule an idea breaks, in the rule's own words", () => {
    const rule = skin.rules[1];
    const out = clean([raw(1, { breaks: "" }), raw(2, { breaks: ` ${rule.toUpperCase()} ` })]);
    expect(out.map((i) => i.breaks)).toEqual([null, rule]);
  });
  it("copies label, job, begins, camera and light from the concept, whatever the model sent", () => {
    const sent = shots().map((s) => ({ ...s, label: "OUTRO", job: "x", begins: "x", camera: "x", light: "x" }));
    const [idea] = clean([raw(1, { shots: sent as RawIdea["shots"] })]);
    expect(idea.shots.map((s) => [s.label, s.job, s.begins, s.camera, s.light]))
      .toEqual(night.beats.map((b) => [b.label, b.job, b.begins, b.camera, b.light]));
    expect(idea.shots[0]).toMatchObject({ happens: "Happens 1", framing: "F 1", movement: "M 1", product: "P 1" });
  });
  it("keeps the concept's framing, movement and product where the model wrote none", () => {
    const [idea] = clean([raw(1, { shots: shots().map((s) => ({ ...s, framing: " ", movement: "", product: "" })) })]);
    expect(idea.shots[0]).toMatchObject({ framing: night.beats[0].framing, movement: night.beats[0].movement, product: night.beats[0].product });
  });
  it("gives a story idea its story, and an idea with no story null", () => {
    const out = clean([raw(1), raw(2, { story: " my sister before her wedding " })], { stories: ["My sister before her wedding"] });
    expect(out.map((i) => [i.title, i.story])).toEqual([["Idea 2", "My sister before her wedding"], ["Idea 1", null]]);
  });
  it("never keeps a story nobody wrote, or the same story twice", () => {
    const out = clean([raw(1, { story: "A made-up story" }), raw(2, { story: "Real" }), raw(3, { story: "Real" })], { stories: ["Real"] });
    expect(out.map((i) => i.story)).toEqual(["Real", null, null]);
  });
  it("returns at most input.count ideas, story ideas first", () => {
    const out = clean([raw(1), raw(2), raw(3, { story: "Real" })], { stories: ["Real"], count: 2 });
    expect(out.map((i) => i.title)).toEqual(["Idea 3", "Idea 1"]);
  });
  it("names the angle by the category's field names, in the category's order, in the product's own spelling", () => {
    const [idea] = clean([raw(1)]);
    expect(idea.angle).toEqual([{ key: "concern", name: "Concern", value: "Concern 1" },
      { key: "moment_of_use", name: "Moment of use", value: "Moment 1" }, { key: "who", name: "Who", value: "Who 1" }]);
    expect(idea.id).toMatch(/^id-/);
    expect(idea.place).toBe("Bathroom mirror");
  });
});
