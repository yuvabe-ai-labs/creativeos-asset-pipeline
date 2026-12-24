import { describe, it, expect, vi, beforeEach } from "vitest";
import { i1 } from "../../__tests__/fixtures";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ insertJob: vi.fn(), getJob: vi.fn(), setJobRunId: vi.fn(), failJob: vi.fn(), trigger: vi.fn() }));
vi.mock("@/lib/jobs/db", () => ({ insertJob: m.insertJob, getJob: m.getJob, setJobRunId: m.setJobRunId, failJob: m.failJob }));
vi.mock("@trigger.dev/sdk", () => ({ tasks: { trigger: m.trigger } }));

import { startReelIdeas } from "../start";
import { getReelIdeasStatus } from "../status";

const input = { productId: "p1", conceptId: "k1", stories: ["A story"], keep: [] };
const args = { orgId: "org-1", clientId: "c1", userId: "user-1", input };

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.insertJob.mockResolvedValue({ id: "j1" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("starting and reading the writing of ideas", () => {
  it("queues the job for the brand", async () => {
    m.trigger.mockResolvedValue({ id: "run-1" });
    expect(await startReelIdeas(args)).toEqual({ jobId: "j1" });
    expect(m.insertJob).toHaveBeenCalledWith({ orgId: "org-1", clientId: "c1", kind: "template-reel-ideas", input, phaseMessage: "Queued…", createdBy: "user-1" });
    expect(m.trigger).toHaveBeenCalledWith("template-reel-ideas", { jobId: "j1" });
    expect(m.setJobRunId).toHaveBeenCalledWith("j1", "run-1");
  });
  it("fails the job and says so when the run can't be queued", async () => {
    m.trigger.mockRejectedValue(new Error("no worker"));
    await expect(startReelIdeas(args)).rejects.toThrow("Could not write ideas. Try again.");
    expect(m.failJob).toHaveBeenCalledWith("j1", "Could not write ideas. Try again.");
  });
  it("gives the status, the line and, once written, the ideas", async () => {
    const base = { kind: "template-reel-ideas", client_id: "c1", error: null };
    m.getJob.mockResolvedValue({ ...base, status: "succeeded", phase_message: "Ideas written", result: { productId: "p1", conceptId: "k1", ideas: [i1] } });
    expect(await getReelIdeasStatus("j1", "c1")).toEqual({ status: "succeeded", phase: "Ideas written", error: null, ideas: [i1] });
    m.getJob.mockResolvedValue({ ...base, status: "running", phase_message: "Writing ideas…", result: null });
    expect(await getReelIdeasStatus("j1", "c1")).toEqual({ status: "running", phase: "Writing ideas…", error: null, ideas: [] });
  });
  it("is null for a missing job, another kind, or another brand's", async () => {
    for (const found of [null, { kind: "product-read", client_id: "c1", status: "succeeded" }, { kind: "template-reel-ideas", client_id: "c2", status: "succeeded" }]) {
      m.getJob.mockResolvedValue(found);
      expect(await getReelIdeasStatus("j1", "c1")).toBeNull();
    }
  });
});
