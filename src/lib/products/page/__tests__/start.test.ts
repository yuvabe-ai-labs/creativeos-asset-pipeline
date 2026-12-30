import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ insertJob: vi.fn(), getJob: vi.fn(), setJobRunId: vi.fn(), failJob: vi.fn(), trigger: vi.fn() }));
vi.mock("@/lib/jobs/db", () => ({ insertJob: m.insertJob, getJob: m.getJob, setJobRunId: m.setJobRunId, failJob: m.failJob }));
vi.mock("@trigger.dev/sdk", () => ({ tasks: { trigger: m.trigger } }));

import { startProductPageRead } from "../start";
import { getProductPageStatus, getProductPageWords } from "../status";

const URL_ = "https://shop.example/p/1";
const args = { clientId: "c1", orgId: "org-1", userId: "user-1", url: URL_ };
const done = { url: URL_, title: "T", text: "the page's words", pictures: [{ url: "https://storage.example/a.jpg", gallery: true }] };
const row = (over: Record<string, unknown> = {}) => ({ kind: "product-page-read", client_id: "c1", status: "succeeded", phase_message: "Pictures ready", error: null, result: done, input: { clientId: "c1", url: URL_ }, ...over });

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.insertJob.mockResolvedValue({ id: "j1" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("starting and following a page read", () => {
  it("queues the job for the brand and fails it if the run can't be queued", async () => {
    m.trigger.mockResolvedValue({ id: "run-1" });
    expect(await startProductPageRead(args)).toEqual({ jobId: "j1" });
    expect(m.insertJob).toHaveBeenCalledWith({ orgId: "org-1", clientId: "c1", kind: "product-page-read", input: { clientId: "c1", url: URL_ }, phaseMessage: "Queued…", createdBy: "user-1" });
    expect(m.trigger).toHaveBeenCalledWith("product-page-read", { jobId: "j1" });
    expect(m.setJobRunId).toHaveBeenCalledWith("j1", "run-1");
    m.trigger.mockRejectedValue(new Error("no worker"));
    await expect(startProductPageRead(args)).rejects.toThrow("Couldn't start reading the page. Try again.");
    expect(m.failJob).toHaveBeenCalledWith("j1", "Couldn't start reading the page. Try again.");
  });
  it("keeps the read it replaces and the saved product it is for on the job", async () => {
    m.trigger.mockResolvedValue({ id: "run-1" });
    await startProductPageRead({ ...args, replaces: "j0", productId: "prod-1" });
    expect(m.insertJob.mock.calls[0][0].input).toEqual({ clientId: "c1", url: URL_, replaces: "j0", productId: "prod-1" });
  });
  it("gives the screen the pictures and never the words", async () => {
    m.getJob.mockResolvedValue(row());
    const status = await getProductPageStatus("j1", "c1");
    expect(status).toEqual({ status: "succeeded", phase: "Pictures ready", error: null, url: URL_, pictures: done.pictures, hasWords: true });
    expect(JSON.stringify(status)).not.toContain("the page's words");
    m.getJob.mockResolvedValue(row({ status: "running", result: null, phase_message: "Reading the page…" }));
    expect(await getProductPageStatus("j1", "c1")).toEqual({ status: "running", phase: "Reading the page…", error: null, url: URL_, pictures: null, hasWords: false });
  });
  it("gives the reading the words of a finished read only", async () => {
    m.getJob.mockResolvedValue(row());
    expect(await getProductPageWords("j1", "c1")).toBe("the page's words");
    m.getJob.mockResolvedValue(row({ status: "running", result: null }));
    expect(await getProductPageWords("j1", "c1")).toBeNull();
  });
  it("is null for a missing job, another kind, or another brand's", async () => {
    for (const job of [null, row({ kind: "product-read" }), row({ client_id: "c2" })]) {
      m.getJob.mockResolvedValue(job);
      expect(await getProductPageStatus("j1", "c1")).toBeNull();
      expect(await getProductPageWords("j1", "c1")).toBeNull();
    }
  });
});
