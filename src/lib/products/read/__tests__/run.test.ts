import { describe, it, expect, vi, beforeEach } from "vitest";
import { skinCategory } from "../../__tests__/fixtures";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({
  getJob: vi.fn(), startJob: vi.fn(), setJobPhase: vi.fn(), succeedJob: vi.fn(), failJob: vi.fn(),
  getActiveKBVersion: vi.fn(), listActiveTemplateCategories: vi.fn(),
}));
vi.mock("@/lib/jobs/db", () => ({ getJob: m.getJob, startJob: m.startJob, setJobPhase: m.setJobPhase, succeedJob: m.succeedJob, failJob: m.failJob }));
vi.mock("@/lib/db/kb", () => ({ getActiveKBVersion: m.getActiveKBVersion }));
vi.mock("@/lib/db/templates", () => ({ listActiveTemplateCategories: m.listActiveTemplateCategories }));
vi.mock("@/lib/image-analysis/gemini", () => ({ generateStructured: vi.fn() }));
vi.mock("@/lib/image-analysis/read-image", () => ({ imageAsJpegBase64: vi.fn() }));
vi.mock("@/lib/scripts/copilot/prompt-context", () => ({ renderKbText: () => "KB SAYS: kojic acid, no cure claims" }));

import { runProductRead } from "../run";

const FAILED = "Couldn't fill in the details. Your pictures are still here. Try again.";
const skin = { ...skinCategory, active: true };
const PICS = ["https://storage.example/a.jpg", "https://storage.example/b.jpg"];
const rawCategory = { categoryKey: "skin", productType: "Night cream", name: "Kojic Night Cream" };
const rawDetails = {
  fixed: [{ key: "what_it_is", value: "A night cream", source: "pictures" }],
  variable: [],
};

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.getJob.mockResolvedValue({ id: "j1", status: "queued", org_id: "org-1", created_by: "user-1", input: { clientId: "c1", pictures: PICS } });
  m.getActiveKBVersion.mockResolvedValue({ output: {} });
  m.listActiveTemplateCategories.mockResolvedValue([skin]);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const prep = () => vi.fn(async (url: string) => `b64:${url}`);

describe("runProductRead", () => {
  it("does nothing for a job that is no longer queued (marked failed, or already running), paying for nothing", async () => {
    for (const status of ["failed", "running", "succeeded"]) {
      m.getJob.mockResolvedValue({ id: "j1", status, org_id: "org-1", created_by: "user-1", input: { clientId: "c1", pictures: PICS } });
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
    expect(second.parts[2].text).toContain("KB SAYS: kojic acid, no cure claims");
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
  it("says the product isn't supported, naming the categories, without asking for details", async () => {
    const generate = vi.fn().mockResolvedValueOnce({ categoryKey: "none", productType: "", name: "Mug" });
    expect(await runProductRead("j1", { generate, prepare: prep() })).toEqual({ supported: false, categories: ["Skin"] });
    expect(generate).toHaveBeenCalledTimes(1);
    expect(m.succeedJob).toHaveBeenCalledWith("j1", { supported: false, categories: ["Skin"] }, expect.any(String));
    expect(m.failJob).not.toHaveBeenCalled();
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
  it("moves the job's line through the four steps", async () => {
    const generate = vi.fn().mockResolvedValueOnce(rawCategory).mockResolvedValueOnce(rawDetails);
    await runProductRead("j1", { generate, prepare: prep() });
    expect(m.startJob).toHaveBeenCalledWith("j1", "Looking at the pictures…");
    expect(m.setJobPhase.mock.calls.map((c) => c[1])).toEqual(["Reading the brand KB…", "Working out the category…", "Filling in the details…"]);
  });
  it("reads with no brand text when the brand has no KB, and does nothing for a missing job", async () => {
    m.getActiveKBVersion.mockResolvedValue(null);
    const generate = vi.fn().mockResolvedValueOnce(rawCategory).mockResolvedValueOnce(rawDetails);
    await runProductRead("j1", { generate, prepare: prep() });
    expect(generate.mock.calls[1][0].parts[2].text).toContain("The brand has no knowledge base yet.");
    m.getJob.mockResolvedValue(null);
    expect(await runProductRead("nope", {})).toBeNull();
  });
});
