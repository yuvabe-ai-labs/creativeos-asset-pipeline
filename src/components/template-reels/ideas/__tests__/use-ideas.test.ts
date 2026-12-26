import { describe, expect, it } from "vitest";
import { i1, i2, i3, i4, idea } from "@/lib/reels/__tests__/fixtures";
import { emptyIdeas, keepOf, landed, pickConcept, picksOf, setStories, started, tickedOf, toggle, type IdeasState } from "../ideas-state";

/** A concept picked, a writing started as job `job` and its ideas on the page. */
const after = (job: string, ideas = [i1, i2, i3, i4], from: IdeasState = pickConcept(emptyIdeas, "c1")) => landed(started(from, job), job, ideas);

describe("the ideas of step 2", () => {
  it("shows no idea until a writing lands, and only the writing it is waiting for", () => {
    const waiting = started(pickConcept(emptyIdeas, "c1"), "job-1");
    expect(waiting.written).toEqual([]);
    expect(landed(waiting, "job-0", [i1]).written).toEqual([]);
    expect(after("job-1").written.map((w) => w.idea.id)).toEqual(["i1", "i2", "i3", "i4"]);
  });
  it("ticks and unticks, in the order ticked", () => {
    let s = after("job-1");
    s = toggle(toggle(s, i3), i1);
    expect(tickedOf(s).map((i) => i.id)).toEqual(["i3", "i1"]);
    expect(tickedOf(toggle(s, i3)).map((i) => i.id)).toEqual(["i1"]);
  });
  it("ignores a fourth tick; an idea that breaks a rule can be ticked like any other", () => {
    const broken = idea("bad", { breaks: "No medical claims" });
    let s = after("job-1", [i1, i2, i3, i4, broken]);
    s = toggle(s, broken);
    expect(tickedOf(s).map((i) => i.id)).toEqual(["bad"]);
    s = [i1, i2, i3].reduce(toggle, s);
    expect(tickedOf(s).map((i) => i.id)).toEqual(["bad", "i1", "i2"]);
  });
  it("pairs each ticked idea with the job that wrote it", () => {
    const s = toggle(after("job-1"), i2);
    expect(picksOf(s)).toEqual([{ jobId: "job-1", ideaId: "i2" }]);
    expect(keepOf(s)).toEqual(picksOf(s));
  });
  it("writing again keeps the ticked ideas, first, and replaces the rest", () => {
    const ticked = toggle(toggle(after("job-1"), i4), i2);
    const again = after("job-2", [idea("n1"), idea("n2"), idea("n3")], ticked);
    expect(again.written.map((w) => w.idea.id)).toEqual(["i4", "i2", "n1", "n2", "n3"]);
    expect(picksOf(again)).toEqual([{ jobId: "job-1", ideaId: "i4" }, { jobId: "job-1", ideaId: "i2" }]);
    expect(picksOf(toggle(again, again.written[2].idea))[2]).toEqual({ jobId: "job-2", ideaId: "n1" });
  });
  it("lands a writing once: a second look at the same job changes nothing", () => {
    const s = toggle(after("job-1"), i1);
    expect(landed(s, "job-1", [i1, i2, i3, i4])).toBe(s);
  });
  it("picking another concept clears the ideas, the ticks, the stories and the writing; the same one changes nothing", () => {
    const s = setStories(toggle(after("job-1"), i1), "My sister before her wedding");
    expect(pickConcept(s, "c1")).toBe(s);
    expect(pickConcept(s, "c2")).toEqual({ ...emptyIdeas, conceptId: "c2" });
  });
});
