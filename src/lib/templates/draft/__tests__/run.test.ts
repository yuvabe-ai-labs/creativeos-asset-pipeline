import { describe, it, expect, vi, beforeEach } from "vitest";
import { skin } from "../../__tests__/fixtures";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ getJob: vi.fn(), startJob: vi.fn(), setJobPhase: vi.fn(), succeedJob: vi.fn(), failJob: vi.fn(), getTemplateCategory: vi.fn() }));
vi.mock("@/lib/jobs/db", () => ({ getJob: m.getJob, startJob: m.startJob, setJobPhase: m.setJobPhase, succeedJob: m.succeedJob, failJob: m.failJob }));
vi.mock("@/lib/db/templates", () => ({ getTemplateCategory: m.getTemplateCategory }));
vi.mock("@/lib/image-analysis/gemini", () => ({ generateStructured: vi.fn() }));
vi.mock("@/lib/media/ffmpeg", () => ({ measureVideo: vi.fn() }));

import { runConceptDraft } from "../run";

const CLIP = "https://storage.example/templates/clips/2b1b1b1b-1b1b-4b1b-8b1b-1b1b1b1b1b1b.mp4";
const FAILED = "Couldn't read the video. Fill the concept in by hand, or try again.";
const rawDraft = {
  name: "Night routine", idea: "Last step before bed.", lengthSeconds: 14, onScreen: "person", sound: "voice",
  cameraStory: "Close and handheld.", feel: "Quiet.",
  beats: [
    { label: "HOOK", startSeconds: 0.1, job: "Open", happens: "h", begins: "b", camera: "c", light: "l", framing: "f", movement: "m", product: "p", sample: "s" },
    { label: "STEP", startSeconds: 3.3, job: "Scoop", happens: "h", begins: "b", camera: "c", light: "l", framing: "f", movement: "m", product: "p", sample: "s" },
  ],
  leftOut: ["Glow jar"], places: ["bathroom"],
};
const videoFetch = (bytes: number, type: string | null, ok = true) =>
  vi.fn(async () => new Response(new Uint8Array(bytes), { status: ok ? 200 : 404, headers: type ? { "content-type": type } : {} })) as unknown as typeof fetch;
const measured = { lengthSeconds: 15, cuts: [3.1, 6.6, 11.1] };

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.getJob.mockResolvedValue({ id: "j1", input: { categoryId: "c1", clipUrl: CLIP } });
  m.getTemplateCategory.mockResolvedValue({ category: skin, concepts: [] });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("runConceptDraft", () => {
  it("reads the video and stores a cleaned draft, saying each step as it goes", async () => {
    const generate = vi.fn().mockResolvedValue(rawDraft);
    const measure = vi.fn().mockResolvedValue(measured);
    const draft = await runConceptDraft("j1", { fetchImpl: videoFetch(1000, "video/mp4"), generate, measure });
    expect(m.startJob).toHaveBeenCalledWith("j1", "Opening the video…");
    expect(m.setJobPhase.mock.calls.map((c) => c[1])).toEqual(["Measuring the cuts…", "Watching the video…", "Writing the draft…"]);
    expect(measure).toHaveBeenCalledWith(expect.any(Buffer), "mp4");
    expect(generate.mock.calls[0][0].parts[0].text).toContain("The picture cuts at these seconds: 3.1, 6.6, 11.1.");
    expect(draft?.measured).toEqual({ lengthSeconds: 15, shots: 4 });
    expect(draft?.beats.map((b) => b.at)).toEqual([0, 3.1]);
    expect(draft).toMatchObject({ cameraStory: "Close and handheld.", leftOut: ["Glow jar"], places: ["bathroom"] });
    expect(generate.mock.calls[0][0].parts[0].text).not.toMatch(/variable/i);
    // Five frames a second: at the model's own one a second it never sees most shots of a fast reel.
    expect(generate.mock.calls[0][0].parts[1]).toEqual({ inlineData: { mimeType: "video/mp4", data: expect.any(String) }, videoMetadata: { fps: 5 } });
    expect(generate.mock.calls[0][0].recordFor).toBeUndefined();
    expect(generate.mock.calls[0][0].model).toBe("gemini-3.8-flash");
    expect(m.succeedJob).toHaveBeenCalledWith("j1", draft, "Draft ready");
  });
  it("fails the job with a sentence, and saves nothing, when the model throws", async () => {
    const generate = vi.fn().mockRejectedValue(new Error("quota"));
    expect(await runConceptDraft("j1", { fetchImpl: videoFetch(1000, "video/mp4"), generate, measure: vi.fn().mockResolvedValue(measured) })).toBeNull();
    expect(m.failJob).toHaveBeenCalledWith("j1", FAILED);
    expect(m.succeedJob).not.toHaveBeenCalled();
  });
  it("fails the job when the video can't be fetched, is empty or is over 20 MB, without calling the model", async () => {
    for (const fetchImpl of [videoFetch(1000, "video/mp4", false), videoFetch(0, "video/mp4"), videoFetch(20 * 1024 * 1024 + 1, "video/mp4")]) {
      const generate = vi.fn();
      expect(await runConceptDraft("j1", { fetchImpl, generate, measure: vi.fn() })).toBeNull();
      expect(generate).not.toHaveBeenCalled();
    }
    expect(m.failJob).toHaveBeenCalledTimes(3);
  });
  it("fails the job when its category has gone", async () => {
    m.getTemplateCategory.mockResolvedValue(null);
    const generate = vi.fn();
    expect(await runConceptDraft("j1", { fetchImpl: videoFetch(1000, "video/mp4"), generate, measure: vi.fn() })).toBeNull();
    expect(m.failJob).toHaveBeenCalledWith("j1", FAILED);
    expect(generate).not.toHaveBeenCalled();
  });
  it("still drafts when the video can't be measured, with no measured lines and measured: null", async () => {
    const generate = vi.fn().mockResolvedValue(rawDraft);
    await runConceptDraft("j1", { fetchImpl: videoFetch(1000, "video/mp4"), generate, measure: vi.fn().mockRejectedValue(new Error("ffmpeg could not measure the video")) });
    expect(generate.mock.calls[0][0].parts[0].text).not.toContain("Measured length");
    expect(m.succeedJob).toHaveBeenCalledWith("j1", expect.objectContaining({ measured: null }), "Draft ready");
    expect(m.failJob).not.toHaveBeenCalled();
  });
  it("takes the video's type from its address when storage doesn't say", async () => {
    const generate = vi.fn().mockResolvedValue(rawDraft);
    m.getJob.mockResolvedValue({ id: "j1", input: { categoryId: "c1", clipUrl: CLIP.replace(".mp4", ".mov") } });
    const measure = vi.fn().mockResolvedValue(measured);
    await runConceptDraft("j1", { fetchImpl: videoFetch(1000, "application/octet-stream"), generate, measure });
    expect(generate.mock.calls[0][0].parts[1].inlineData.mimeType).toBe("video/quicktime");
    expect(measure).toHaveBeenCalledWith(expect.any(Buffer), "mov");
  });
  it("does nothing for a job that isn't there", async () => {
    m.getJob.mockResolvedValue(null);
    expect(await runConceptDraft("nope", {})).toBeNull();
    expect(m.startJob).not.toHaveBeenCalled();
  });
});
