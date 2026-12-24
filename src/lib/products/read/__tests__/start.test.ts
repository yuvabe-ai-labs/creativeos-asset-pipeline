import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ insertJob: vi.fn(), getJob: vi.fn(), setJobRunId: vi.fn(), failJob: vi.fn(), trigger: vi.fn() }));
vi.mock("@/lib/jobs/db", () => ({ insertJob: m.insertJob, getJob: m.getJob, setJobRunId: m.setJobRunId, failJob: m.failJob }));
vi.mock("@trigger.dev/sdk", () => ({ tasks: { trigger: m.trigger } }));

import { startProductRead } from "../start";
import { getProductReadStatus } from "../status";

const args = { clientId: "c1", orgId: "org-1", userId: "user-1", pictures: ["https://storage.example/a.jpg"], pageJobId: "page-job" as string | null };

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.insertJob.mockResolvedValue({ id: "j1" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("starting and reading a product reading", () => {
  it("queues the job for the brand and fails it if the run can't be queued", async () => {
    m.trigger.mockResolvedValue({ id: "run-1" });
    expect(await startProductRead(args)).toEqual({ jobId: "j1" });
    expect(m.insertJob).toHaveBeenCalledWith({ orgId: "org-1", clientId: "c1", kind: "product-read", input: { clientId: "c1", pictures: args.pictures, pageJobId: "page-job" }, phaseMessage: "Queued…", createdBy: "user-1" });
    expect(m.trigger).toHaveBeenCalledWith("product-read", { jobId: "j1" });
    expect(m.setJobRunId).toHaveBeenCalledWith("j1", "run-1");
    m.trigger.mockRejectedValue(new Error("no worker"));
    await expect(startProductRead(args)).rejects.toThrow("Couldn't start filling in the details. Try again.");
    expect(m.failJob).toHaveBeenCalledWith("j1", "Couldn't start filling in the details. Try again.");
  });
  it("gives the status, the line, the reading and the pictures", async () => {
    const read = { supported: false, categories: ["Skin"] };
    m.getJob.mockResolvedValue({ kind: "product-read", client_id: "c1", status: "succeeded", phase_message: "Done", error: null, result: read, input: { clientId: "c1", pictures: args.pictures, pageJobId: "page-job" } });
    expect(await getProductReadStatus("j1", "c1")).toEqual({ status: "succeeded", phase: "Done", error: null, read, pictures: args.pictures, hasPage: true });
    m.getJob.mockResolvedValue({ kind: "product-read", client_id: "c1", status: "succeeded", phase_message: "Done", error: null, result: read, input: { clientId: "c1", pictures: args.pictures } });
    expect((await getProductReadStatus("j1", "c1"))?.hasPage).toBe(false); // a reading started before the page link
    m.getJob.mockResolvedValue({ kind: "product-read", client_id: "c1", status: "running", phase_message: "Looking at the pictures…", error: null, result: null, input: { clientId: "c1", pictures: args.pictures } });
    expect(await getProductReadStatus("j1", "c1")).toMatchObject({ status: "running", read: null });
  });
  it("is null for a missing job, another kind, or another brand's", async () => {
    m.getJob.mockResolvedValue(null);
    expect(await getProductReadStatus("j1", "c1")).toBeNull();
    m.getJob.mockResolvedValue({ kind: "editor-export", client_id: "c1", status: "succeeded" });
    expect(await getProductReadStatus("j1", "c1")).toBeNull();
    m.getJob.mockResolvedValue({ kind: "product-read", client_id: "c2", status: "succeeded" });
    expect(await getProductReadStatus("j1", "c1")).toBeNull();
  });
});
