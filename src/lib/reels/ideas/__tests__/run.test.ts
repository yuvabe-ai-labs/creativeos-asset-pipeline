import { describe, it, expect, vi, beforeEach } from "vitest";
import { details, i1, night, product, skin } from "../../__tests__/fixtures";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({
  getJob: vi.fn(), startJob: vi.fn(), setJobPhase: vi.fn(), succeedJob: vi.fn(), failJob: vi.fn(),
  getClientProduct: vi.fn(), getTemplateCategoryOnly: vi.fn(), listConceptsOfCategory: vi.fn(), getActiveKBVersion: vi.fn(),
}));
vi.mock("@/lib/jobs/db", () => ({ getJob: m.getJob, startJob: m.startJob, setJobPhase: m.setJobPhase, succeedJob: m.succeedJob, failJob: m.failJob }));
vi.mock("@/lib/db/products", () => ({ getClientProduct: m.getClientProduct }));
vi.mock("@/lib/db/templates", () => ({ getTemplateCategoryOnly: m.getTemplateCategoryOnly }));
vi.mock("@/lib/db/reels", () => ({ listConceptsOfCategory: m.listConceptsOfCategory }));
vi.mock("@/lib/db/kb", () => ({ getActiveKBVersion: m.getActiveKBVersion }));
vi.mock("@/lib/image-analysis/gemini", () => ({ generateStructured: vi.fn() }));

import { runReelIdeas } from "../run";
import { ideasFromPicks } from "../status";

const FAILED = "Could not write ideas. Try again.";
const category = { ...skin, active: true };
const rich = { ...product, details: details({ who: 3, concern: 3, moment: 3 }) };
const input = { productId: product.id, conceptId: night.id, stories: [], keep: [] as Array<{ jobId: string; ideaId: string }> };
const job = (over: Record<string, unknown> = {}) =>
  ({ id: "j1", kind: "template-reel-ideas", status: "queued", org_id: "org-1", client_id: "c1", created_by: "user-1", input, ...over });
const rawIdea = (n: number) => ({
  title: `Idea ${n}`, premise: "", place: "Bathroom", story: "", breaks: "",
  angle: [{ key: "who", value: `Who ${n}` }, { key: "concern", value: `Concern ${n}` }, { key: "moment_of_use", value: `Moment ${n}` }],
  shots: night.beats.map((_, i) => ({ happens: `H${i}`, framing: "", movement: "", product: "" })),
});
const raw = { ideas: [rawIdea(1), rawIdea(2)] };

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.getJob.mockResolvedValue(job());
  m.getClientProduct.mockResolvedValue(rich);
  m.getTemplateCategoryOnly.mockResolvedValue(category);
  m.listConceptsOfCategory.mockResolvedValue([night]);
  m.getActiveKBVersion.mockRejectedValue(new Error("the brand KB must never be read (D681)"));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("runReelIdeas", () => {
  it("writes ideas in one call and stores them on the job with their product and concept", async () => {
    const generate = vi.fn().mockResolvedValue(raw);
    await runReelIdeas("j1", { generate });
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate.mock.calls[0][0]).toMatchObject({ model: "gemini-3.8-flash", recordFor: { orgId: "org-1", clientId: "c1", userId: "user-1" } });
    expect(generate.mock.calls[0][0].parts[0].text).toContain("Write 5 ideas.");
    const [id, result, phase] = m.succeedJob.mock.calls[0];
    expect([id, phase]).toEqual(["j1", "Ideas written"]);
    expect(result).toMatchObject({ productId: product.id, conceptId: night.id });
    expect(result.ideas.map((i: { title: string }) => i.title)).toEqual(["Idea 1", "Idea 2"]);
    expect(m.getClientProduct).toHaveBeenCalledWith("c1", product.id);
    expect(m.failJob).not.toHaveBeenCalled();
  });
  it("does nothing for a job that is no longer queued, paying for nothing", async () => {
    for (const status of ["failed", "running", "succeeded"]) {
      m.getJob.mockResolvedValue(job({ status }));
      const generate = vi.fn();
      await runReelIdeas("j1", { generate });
      expect(generate).not.toHaveBeenCalled();
      expect(m.startJob).not.toHaveBeenCalled();
    }
  });
  it("says which detail needs answers when the product has none for it, and asks the model nothing", async () => {
    m.getClientProduct.mockResolvedValue({ ...product, details: details({ who: 2, concern: 0, moment: 2 }) });
    const generate = vi.fn();
    await runReelIdeas("j1", { generate });
    expect(m.failJob).toHaveBeenCalledWith("j1", 'Add more answers to "Concern" on the product to get ideas.');
    expect(generate).not.toHaveBeenCalled();
  });
  it("asks for no more ideas than the product's answers allow", async () => {
    m.getClientProduct.mockResolvedValue({ ...product, details: details({ who: 1, concern: 1, moment: 2 }) });
    const generate = vi.fn().mockResolvedValue(raw);
    await runReelIdeas("j1", { generate });
    expect(generate.mock.calls[0][0].parts[0].text).toContain("Write 2 ideas.");
  });
  it("fails with a sentence when the model fails, or writes nothing that can be kept", async () => {
    await runReelIdeas("j1", { generate: vi.fn().mockRejectedValue(new Error("boom")) });
    expect(m.failJob).toHaveBeenCalledWith("j1", FAILED);
    m.failJob.mockReset();
    m.getJob.mockResolvedValue(job());
    await runReelIdeas("j1", { generate: vi.fn().mockResolvedValue({ ideas: [{ ...rawIdea(1), shots: [] }] }) });
    expect(m.failJob).toHaveBeenCalledWith("j1", FAILED);
    expect(m.succeedJob).not.toHaveBeenCalled();
  });
  it("fails for a concept of another category, one switched off, or one that does not suit the product's type", async () => {
    for (const concepts of [[], [{ ...night, active: false }], [{ ...night, productTypes: ["sunscreen"] }]]) {
      m.failJob.mockReset();
      m.listConceptsOfCategory.mockResolvedValue(concepts);
      const generate = vi.fn();
      await runReelIdeas("j1", { generate });
      expect(m.failJob).toHaveBeenCalledWith("j1", FAILED);
      expect(generate).not.toHaveBeenCalled();
    }
  });
  it("fails for a product that is not this brand's, or a category that is switched off", async () => {
    m.getClientProduct.mockResolvedValue(null);
    await runReelIdeas("j1", { generate: vi.fn() });
    expect(m.failJob).toHaveBeenCalledWith("j1", FAILED);
    m.failJob.mockReset();
    m.getClientProduct.mockResolvedValue(rich);
    m.getTemplateCategoryOnly.mockResolvedValue({ ...category, active: false });
    await runReelIdeas("j1", { generate: vi.fn() });
    expect(m.failJob).toHaveBeenCalledWith("j1", FAILED);
  });
  it("keeps the ticked ideas' angles out of the new ones and writes that many fewer", async () => {
    const kept = { ...i1, id: "kept", angle: [{ key: "concern", name: "Concern", value: "Concern 1" }, { key: "moment_of_use", name: "Moment of use", value: "Moment 1" }, { key: "who", name: "Who", value: "Who 1" }] };
    const earlier = { id: "j0", kind: "template-reel-ideas", status: "succeeded", client_id: "c1", result: { productId: product.id, conceptId: night.id, ideas: [kept] } };
    m.getJob.mockImplementation(async (id: string) => (id === "j0" ? earlier : job({ input: { ...input, keep: [{ jobId: "j0", ideaId: "kept" }] } })));
    const generate = vi.fn().mockResolvedValue(raw);
    await runReelIdeas("j1", { generate });
    const text = generate.mock.calls[0][0].parts[0].text;
    expect(text).toContain("Write 4 ideas.");
    expect(text).toContain("Already kept");
    expect(m.succeedJob.mock.calls[0][1].ideas.map((i: { title: string }) => i.title)).toEqual(["Idea 2"]);
  });
});

describe("ideasFromPicks", () => {
  const result = { productId: product.id, conceptId: night.id, ideas: [i1] };
  const done = (over: Record<string, unknown> = {}) => ({ id: "j0", kind: "template-reel-ideas", status: "succeeded", client_id: "c1", result, ...over });
  const pick = [{ jobId: "j0", ideaId: i1.id }];
  it("reads ticked ideas back by id, in the order ticked, one read per job", async () => {
    m.getJob.mockResolvedValue(done({ result: { ...result, ideas: [i1, { ...i1, id: "b" }] } }));
    const out = await ideasFromPicks("c1", product.id, night.id, [{ jobId: "j0", ideaId: "b" }, { jobId: "j0", ideaId: i1.id }]);
    expect(out?.map((i) => i.id)).toEqual(["b", i1.id]);
    expect(m.getJob).toHaveBeenCalledTimes(1);
  });
  it("is null for another brand's job, another product, another concept, another kind, an unfinished job or an unknown idea", async () => {
    const cases = [done({ client_id: "c2" }), done({ result: { ...result, productId: "other" } }), done({ result: { ...result, conceptId: "other" } }),
      done({ kind: "product-read" }), done({ status: "running", result: null }), done({ result: { ...result, ideas: [] } }), null];
    for (const found of cases) {
      m.getJob.mockResolvedValue(found);
      expect(await ideasFromPicks("c1", product.id, night.id, pick)).toBeNull();
    }
  });
});
