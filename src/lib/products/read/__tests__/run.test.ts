import { describe, it, expect, vi, beforeEach } from "vitest";
import { skinCategory } from "../../__tests__/fixtures";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({
  getJob: vi.fn(), startJob: vi.fn(), setJobPhase: vi.fn(), succeedJob: vi.fn(), failJob: vi.fn(),
  getActiveKBVersion: vi.fn(), listActiveTemplateCategories: vi.fn(), pageWords: vi.fn(),
}));
vi.mock("@/lib/jobs/db", () => ({ getJob: m.getJob, startJob: m.startJob, setJobPhase: m.setJobPhase, succeedJob: m.succeedJob, failJob: m.failJob }));
vi.mock("@/lib/db/kb", () => ({ getActiveKBVersion: m.getActiveKBVersion }));
vi.mock("@/lib/db/templates", () => ({ listActiveTemplateCategories: m.listActiveTemplateCategories }));
vi.mock("@/lib/image-analysis/gemini", () => ({ generateStructured: vi.fn() }));
vi.mock("@/lib/image-analysis/read-image", () => ({ imageAsJpegBase64: vi.fn() }));
vi.mock("@/lib/products/page/status", () => ({ getProductPageWords: m.pageWords }));

import { runProductRead } from "../run";

const FAILED = "Couldn't fill in the details. Your pictures are still here. Try again.";
const skin = { ...skinCategory, active: true };
const PICS = ["https://storage.example/a.jpg", "https://storage.example/b.jpg"];
const rawCategory = { kind: "night cream", categoryKey: "skin", productType: "Night cream", name: "Kojic Night Cream" };
const rawDetails = {
  fixed: [{ key: "what_it_is", value: "A night cream", source: "pictures", quote: "" }],
  variable: [],
  maySay: [],
};
const job = (over: Record<string, unknown> = {}, pageJobId: string | null = null) =>
  ({ id: "j1", status: "queued", org_id: "org-1", created_by: "user-1", input: { clientId: "c1", pictures: PICS, pageJobId }, ...over });

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.getJob.mockResolvedValue(job());
  m.getActiveKBVersion.mockRejectedValue(new Error("the brand KB must never be read (D681)"));
  m.listActiveTemplateCategories.mockResolvedValue([skin]);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const prep = () => vi.fn(async (url: string) => `b64:${url}`);

describe("runProductRead", () => {
  it("does nothing for a job that is no longer queued (marked failed, or already running), paying for nothing", async () => {
    for (const status of ["failed", "running", "succeeded"]) {
      m.getJob.mockResolvedValue(job({ status }));
      const generate = vi.fn();
      const prepare = prep();
      expect(await runProductRead("j1", { generate, prepare })).toBeNull();
      expect(prepare).not.toHaveBeenCalled();
      expect(generate).not.toHaveBeenCalled();
      expect(m.startJob).not.toHaveBeenCalled();
      expect(m.succeedJob).not.toHaveBeenCalled();
      expect(m.failJob).not.toHaveBeenCalled();
    }
  });
  it("chooses the category, fills its details and stores the reading on the job", async () => {
    const generate = vi.fn().mockResolvedValueOnce(rawCategory).mockResolvedValueOnce(rawDetails);
    const read = await runProductRead("j1", { generate, prepare: prep() });
    expect(generate).toHaveBeenCalledTimes(2);
    const [first, second] = generate.mock.calls.map((c) => c[0]);
    expect(first.parts.slice(0, 2)).toEqual(PICS.map((u) => ({ inlineData: { mimeType: "image/jpeg", data: `b64:${u}` } })));
    expect(first.parts[2].text).toContain("skin — Skin");
    expect(second.parts.slice(0, 2)).toEqual(first.parts.slice(0, 2));
    expect(second.parts[2].text).not.toContain("The page:");
    expect(m.getActiveKBVersion).not.toHaveBeenCalled();
    expect(m.pageWords).not.toHaveBeenCalled();
    expect(second.parts[2].text).toContain("Product type: Night cream");
    expect(first.model).toBe("gemini-3.8-flash");
    expect(read).toMatchObject({ supported: true, categoryId: skin.id, name: "Kojic Night Cream", productType: "Night cream" });
    expect(m.succeedJob).toHaveBeenCalledWith("j1", read, expect.any(String));
    expect(m.failJob).not.toHaveBeenCalled();
  });
  it("records both calls against the brand", async () => {
    const generate = vi.fn().mockResolvedValueOnce(rawCategory).mockResolvedValueOnce(rawDetails);
    await runProductRead("j1", { generate, prepare: prep() });
    for (const call of generate.mock.calls) expect(call[0].recordFor).toEqual({ orgId: "org-1", clientId: "c1", userId: "user-1" });
  });
  it("says the product isn't supported, naming what it took it to be and the categories, without asking for details", async () => {
    const generate = vi.fn().mockResolvedValueOnce({ kind: ' "Coffee mug". ', categoryKey: "none", productType: "", name: "Mug" });
    const result = { supported: false, categories: ["Skin"], kind: "Coffee mug" };
    expect(await runProductRead("j1", { generate, prepare: prep() })).toEqual(result);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(m.succeedJob).toHaveBeenCalledWith("j1", result, expect.any(String));
    expect(m.failJob).not.toHaveBeenCalled();
  });
  it("keeps no kind when the model gave none", async () => {
    const generate = vi.fn().mockResolvedValueOnce({ kind: " ", categoryKey: "none", productType: "", name: "Mug" });
    expect(await runProductRead("j1", { generate, prepare: prep() })).toEqual({ supported: false, categories: ["Skin"] });
  });
  it("does the same when no category is switched on, without calling the model", async () => {
    m.listActiveTemplateCategories.mockResolvedValue([]);
    const generate = vi.fn();
    expect(await runProductRead("j1", { generate, prepare: prep() })).toEqual({ supported: false, categories: [] });
    expect(generate).not.toHaveBeenCalled();
    expect(m.succeedJob).toHaveBeenCalledWith("j1", { supported: false, categories: [] }, expect.any(String));
  });
  it("fails the job with one sentence when a picture can't be fetched or the model throws", async () => {
    const generate = vi.fn();
    expect(await runProductRead("j1", { generate, prepare: vi.fn().mockRejectedValue(new Error("image download failed: HTTP 404")) })).toBeNull();
    expect(generate).not.toHaveBeenCalled();
    expect(await runProductRead("j1", { generate: vi.fn().mockRejectedValue(new Error("quota")), prepare: prep() })).toBeNull();
    expect(m.failJob).toHaveBeenCalledTimes(2);
    expect(m.failJob).toHaveBeenCalledWith("j1", FAILED);
    expect(m.succeedJob).not.toHaveBeenCalled();
  });
  it("moves the job's line through its steps, with no brand KB step", async () => {
    const generate = vi.fn().mockResolvedValueOnce(rawCategory).mockResolvedValueOnce(rawDetails);
    await runProductRead("j1", { generate, prepare: prep() });
    expect(m.startJob).toHaveBeenCalledWith("j1", "Looking at the pictures…");
    expect(m.setJobPhase.mock.calls.map((c) => c[1])).toEqual(["Working out the category…", "Filling in the details…"]);
  });
  it("gives the page's words to both calls and to the check, and says it is reading the page", async () => {
    m.getJob.mockResolvedValue(job({}, "page-job"));
    m.pageWords.mockResolvedValue("Helps target dark spots. " + "x".repeat(50_000));
    const generate = vi.fn().mockResolvedValueOnce(rawCategory).mockResolvedValueOnce({ fixed: [], variable: [], maySay: [
      { claim: "Targets dark spots", source: "page", quote: "helps target dark spots" },
      { claim: "Cures acne", source: "page", quote: "cures acne" },
    ] });
    const read = await runProductRead("j1", { generate, prepare: prep() });
    expect(m.pageWords).toHaveBeenCalledWith("page-job", "c1");
    expect(read).toMatchObject({ supported: true, maySay: [{ value: "Targets dark spots", source: "page" }] });
    const [first, second] = generate.mock.calls.map((c) => c[0].parts[2].text as string);
    expect(first).toContain("The page:\nHelps target dark spots.");
    expect(second).toContain("The page:\nHelps target dark spots.");
    expect(second.length).toBeLessThan(41_000); // the page's words are cut to 40,000 characters
    expect(m.setJobPhase.mock.calls.map((c) => c[1])).toEqual(["Reading the product page…", "Working out the category…", "Filling in the details…"]);
  });
  it("reads the pictures alone when the page's words can no longer be found", async () => {
    m.getJob.mockResolvedValue(job({}, "page-job"));
    m.pageWords.mockResolvedValue(null);
    const generate = vi.fn().mockResolvedValueOnce(rawCategory).mockResolvedValueOnce(rawDetails);
    expect(await runProductRead("j1", { generate, prepare: prep() })).toMatchObject({ supported: true });
    expect(generate.mock.calls[1][0].parts[2].text).not.toContain("The page:");
  });
  it("does nothing for a missing job", async () => {
    m.getJob.mockResolvedValue(null);
    expect(await runProductRead("nope", {})).toBeNull();
  });
});
