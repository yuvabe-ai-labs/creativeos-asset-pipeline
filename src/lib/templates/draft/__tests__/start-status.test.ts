import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ insertJob: vi.fn(), getJob: vi.fn(), setJobRunId: vi.fn(), failJob: vi.fn(), trigger: vi.fn() }));
vi.mock("@/lib/jobs/db", () => ({ insertJob: m.insertJob, getJob: m.getJob, setJobRunId: m.setJobRunId, failJob: m.failJob }));
vi.mock("@trigger.dev/sdk", () => ({ tasks: { trigger: m.trigger } }));

import { startConceptDraft } from "../start";
import { getConceptDraftStatus } from "../status";

const args = { categoryId: "c1", clipUrl: "https://storage.example/templates/clips/x.mp4", orgId: "org-1", userId: "admin-1" };

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.insertJob.mockResolvedValue({ id: "j1" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("starting and reading a concept draft", () => {
  it("queues a job for the admin's own org with no client, and starts the task", async () => {
    m.trigger.mockResolvedValue({ id: "run-1" });
    expect(await startConceptDraft(args)).toEqual({ jobId: "j1" });
    expect(m.insertJob).toHaveBeenCalledWith({ orgId: "org-1", clientId: null, kind: "template-concept-draft", input: { categoryId: "c1", clipUrl: args.clipUrl, source: null }, phaseMessage: "Queued…", createdBy: "admin-1" });
    expect(m.trigger).toHaveBeenCalledWith("template-concept-draft", { jobId: "j1" });
    expect(m.setJobRunId).toHaveBeenCalledWith("j1", "run-1");
  });
  it("carries the video's source into the job when there is one", async () => {
    m.trigger.mockResolvedValue({ id: "run-1" });
    const source = { url: "https://www.pinterest.com/pin/1/", by: "someone", title: "A reel", description: "" };
    await startConceptDraft({ ...args, source });
    expect(m.insertJob).toHaveBeenCalledWith(expect.objectContaining({ input: { categoryId: "c1", clipUrl: args.clipUrl, source } }));
  });
  it("fails the job and throws when the task can't be started", async () => {
    m.trigger.mockRejectedValue(new Error("no worker"));
    await expect(startConceptDraft(args)).rejects.toThrow("Couldn't start reading the video. Try again.");
    expect(m.failJob).toHaveBeenCalledWith("j1", "Couldn't start reading the video. Try again.");
  });
  it("gives the status, the line and the draft", async () => {
    const draft = { name: "Night routine" };
    m.getJob.mockResolvedValue({ kind: "template-concept-draft", status: "succeeded", phase_message: "Draft ready", error: null, result: draft, input: { categoryId: "c1", clipUrl: args.clipUrl } });
    expect(await getConceptDraftStatus("j1")).toEqual({ status: "succeeded", phase: "Draft ready", error: null, draft, clipUrl: args.clipUrl, source: null });
    m.getJob.mockResolvedValue({ kind: "template-concept-draft", status: "running", phase_message: "Watching the video…", error: null, result: null, input: { categoryId: "c1", clipUrl: args.clipUrl, source: { url: "https://www.pinterest.com/pin/1/", by: "", title: "", description: "" } } });
    expect(await getConceptDraftStatus("j1")).toEqual({ status: "running", phase: "Watching the video…", error: null, draft: null, clipUrl: args.clipUrl, source: { url: "https://www.pinterest.com/pin/1/", by: "", title: "", description: "" } });
  });
  it("is null for a missing job or a job of another kind", async () => {
    m.getJob.mockResolvedValue(null);
    expect(await getConceptDraftStatus("j1")).toBeNull();
    m.getJob.mockResolvedValue({ kind: "editor-export", status: "succeeded", phase_message: null, error: null, result: { url: "x" } });
    expect(await getConceptDraftStatus("j1")).toBeNull();
  });
});
