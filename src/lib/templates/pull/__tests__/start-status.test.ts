import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ insertJob: vi.fn(), getJob: vi.fn(), setJobRunId: vi.fn(), failJob: vi.fn(), trigger: vi.fn() }));
vi.mock("@/lib/jobs/db", () => ({ insertJob: m.insertJob, getJob: m.getJob, setJobRunId: m.setJobRunId, failJob: m.failJob }));
vi.mock("@trigger.dev/sdk", () => ({ tasks: { trigger: m.trigger } }));

import { startClipPull, COULD_NOT_START_PULL } from "../start";
import { getClipPullStatus } from "../status";

const input = { pinUrl: "https://in.pinterest.com/pin/1/" };

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.insertJob.mockResolvedValue({ id: "j1" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("starting and reading a pull", () => {
  it("queues a job for the admin's own org with no client, and starts the task", async () => {
    m.trigger.mockResolvedValue({ id: "run-1" });
    expect(await startClipPull({ input, orgId: "org-1", userId: "admin-1" })).toEqual({ jobId: "j1" });
    expect(m.insertJob).toHaveBeenCalledWith({ orgId: "org-1", clientId: null, kind: "template-clip-pull", input, phaseMessage: "Queued…", createdBy: "admin-1" });
    expect(m.trigger).toHaveBeenCalledWith("template-clip-pull", { jobId: "j1" });
    expect(m.setJobRunId).toHaveBeenCalledWith("j1", "run-1");
  });
  it("fails the job and throws when the task can't be started", async () => {
    m.trigger.mockRejectedValue(new Error("no worker"));
    await expect(startClipPull({ input, orgId: "org-1", userId: "admin-1" })).rejects.toThrow(COULD_NOT_START_PULL);
    expect(m.failJob).toHaveBeenCalledWith("j1", COULD_NOT_START_PULL);
  });
  it("gives the status, the line and, once done, what was pulled", async () => {
    const pulled = { clipUrl: "https://storage.example/x.mp4", source: null, measured: null };
    m.getJob.mockResolvedValue({ kind: "template-clip-pull", status: "succeeded", phase_message: "Video ready", error: null, result: pulled, input });
    expect(await getClipPullStatus("j1")).toEqual({ from: "pin", status: "succeeded", phase: "Video ready", error: null, pulled });
    m.getJob.mockResolvedValue({ kind: "template-clip-pull", status: "running", phase_message: "Getting the video…", error: null, result: null, input });
    expect(await getClipPullStatus("j1")).toEqual({ from: "pin", status: "running", phase: "Getting the video…", error: null, pulled: null });
  });
  it("says where the video comes from, which decides the steps the page shows", async () => {
    const job = { kind: "template-clip-pull", status: "running", phase_message: "Opening the reel…", error: null, result: null };
    m.getJob.mockResolvedValue({ ...job, input: { instagramUrl: "https://www.instagram.com/reel/abc/" } });
    expect((await getClipPullStatus("j1"))?.from).toBe("reel");
    m.getJob.mockResolvedValue({ ...job, input: { clipUrl: "https://storage.example/x.mp4" } });
    expect((await getClipPullStatus("j1"))?.from).toBe("upload");
  });
  it("is null for a missing job or a job of another kind", async () => {
    m.getJob.mockResolvedValue(null);
    expect(await getClipPullStatus("j1")).toBeNull();
    m.getJob.mockResolvedValue({ kind: "template-concept-draft", status: "succeeded", phase_message: null, error: null, result: {} });
    expect(await getClipPullStatus("j1")).toBeNull();
  });
});
