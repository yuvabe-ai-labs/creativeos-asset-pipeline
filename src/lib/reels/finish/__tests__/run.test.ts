import { describe, expect, it, vi } from "vitest";
import type { ReelFinishRow } from "@/lib/db/types";
import { FinalFinishFailure } from "../errors";
import { runReelFinish, type FinishDeps, type FinishPayload } from "../run";

const payload: FinishPayload = { reelId: "r1", clientId: "c1", versionId: "v1", clipUrl: "https://files/clip.mp4", token: "t1" };
const row = (over: Partial<ReelFinishRow> = {}): ReelFinishRow => ({
  id: "f1", org_id: "o1", reel_id: "r1", version_id: "v1", status: "working", steps: [], words: null, output: null, error: null,
  faults: [], notes: [], kept: false, as_made: null,
  run_token: "t1", created_at: "", updated_at: "", ...over,
});
const words = Array.from({ length: 48 }, (_, i) => ({ text: `w${i}`, start: i * 0.4, end: i * 0.4 + 0.3 }));
const good = { width: 1080, height: 1920, seconds: 20.04, hasAudio: true };

function deps(over: Partial<FinishDeps> = {}): FinishDeps {
  return {
    getFinish: vi.fn(async () => row()),
    saveWords: vi.fn(async () => {}),
    setSteps: vi.fn(async () => {}),
    complete: vi.fn(async () => {}),
    listen: vi.fn(async () => words),
    tmpDir: vi.fn(async () => "/tmp/finish"),
    download: vi.fn(async () => {}),
    measure: vi.fn(async () => good),
    buildPage: vi.fn(async () => {}),
    render: vi.fn(async () => ({ ok: true, seconds: 40, tail: "" })),
    upload: vi.fn(async () => "https://files/finished.mp4"),
    cleanUp: vi.fn(async () => {}),
    log: vi.fn(),
    ...over,
  };
}
const order = (fn: unknown) => (fn as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0];

describe("finishing a reel's clip", () => {
  it("listens, renders, uploads and completes", async () => {
    const d = deps();
    expect(await runReelFinish(payload, d)).toBe("done");
    expect(d.listen).toHaveBeenCalledWith("https://files/clip.mp4");
    expect(d.buildPage).toHaveBeenCalledWith("/tmp/finish", expect.objectContaining({ seconds: 20.04, words }));
    expect(d.complete).toHaveBeenCalledWith("v1", "t1", "https://files/finished.mp4");
    expect(d.setSteps).toHaveBeenLastCalledWith("v1", "t1", [{ key: "listen", result: "48 words heard" }, { key: "render", result: "Done" }]);
  });
  it("says what it is doing now, one step at a time", async () => {
    const d = deps();
    await runReelFinish(payload, d);
    expect((d.setSteps as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[2])).toEqual([
      [{ key: "listen", result: null }],
      [{ key: "listen", result: "48 words heard" }, { key: "render", result: null }],
      [{ key: "listen", result: "48 words heard" }, { key: "render", result: "Done" }],
    ]);
  });
  it("does not listen twice: words already on the row are used", async () => {
    const d = deps({ getFinish: vi.fn(async () => row({ words })) });
    expect(await runReelFinish(payload, d)).toBe("done");
    expect(d.listen).not.toHaveBeenCalled();
    expect(d.saveWords).not.toHaveBeenCalled();
  });
  it("saves the words before the render starts", async () => {
    const d = deps();
    await runReelFinish(payload, d);
    expect(d.saveWords).toHaveBeenCalledWith("v1", "t1", words);
    expect(order(d.saveWords)).toBeLessThan(order(d.render));
  });
  it("one word is said as one word", async () => {
    const d = deps({ listen: vi.fn(async () => words.slice(0, 1)) });
    await runReelFinish(payload, d);
    expect(d.setSteps).toHaveBeenLastCalledWith("v1", "t1", [{ key: "listen", result: "1 word heard" }, { key: "render", result: "Done" }]);
  });
  it("a clip with no voice is done with no file and no render", async () => {
    const d = deps({ listen: vi.fn(async () => []) });
    expect(await runReelFinish(payload, d)).toBe("no-voice");
    expect(d.saveWords).toHaveBeenCalledWith("v1", "t1", []);
    expect(d.render).not.toHaveBeenCalled();
    expect(d.upload).not.toHaveBeenCalled();
    expect(d.complete).toHaveBeenCalledWith("v1", "t1", null);
    expect(d.setSteps).toHaveBeenLastCalledWith("v1", "t1", [{ key: "listen", result: "No voice heard" }]);
  });
  it("stops quietly when a newer run holds the row", async () => {
    const d = deps({ getFinish: vi.fn(async () => null) });
    expect(await runReelFinish(payload, d)).toBe("replaced");
    for (const fn of [d.listen, d.saveWords, d.setSteps, d.render, d.upload, d.complete]) expect(fn).not.toHaveBeenCalled();
  });
  it("a speech service that answered with an error is final", async () => {
    const d = deps({ listen: vi.fn(async () => { throw new FinalFinishFailure("422"); }) });
    await expect(runReelFinish(payload, d)).rejects.toBeInstanceOf(FinalFinishFailure);
    expect(d.render).not.toHaveBeenCalled();
    expect(d.complete).not.toHaveBeenCalled();
  });
  it("a render that failed throws with its output", async () => {
    const d = deps({ render: vi.fn(async () => ({ ok: false, seconds: 3, tail: "boom" })) });
    await expect(runReelFinish(payload, d)).rejects.toThrow(/boom/);
    expect(d.upload).not.toHaveBeenCalled();
    expect(d.complete).not.toHaveBeenCalled();
  });
  it("a file with no sound is a failure, and is not kept", async () => {
    const measure = vi.fn().mockResolvedValueOnce(good).mockResolvedValueOnce({ ...good, hasAudio: false });
    const d = deps({ measure });
    await expect(runReelFinish(payload, d)).rejects.toThrow(/no sound/);
    expect(d.upload).not.toHaveBeenCalled();
  });
  it("clears its folder whether it worked or not", async () => {
    const ok = deps();
    await runReelFinish(payload, ok);
    expect(ok.cleanUp).toHaveBeenCalledWith("/tmp/finish");
    const bad = deps({ render: vi.fn(async () => ({ ok: false, seconds: 3, tail: "boom" })) });
    await runReelFinish(payload, bad).catch(() => {});
    expect(bad.cleanUp).toHaveBeenCalledWith("/tmp/finish");
  });
  it("words heard but never saved: final, and the clip was listened to once (rule 12)", async () => {
    const d = deps({ saveWords: vi.fn(async () => { throw new Error("database down"); }) });
    await expect(runReelFinish(payload, d)).rejects.toBeInstanceOf(FinalFinishFailure);
    expect(d.listen).toHaveBeenCalledTimes(1);
    expect(d.saveWords).toHaveBeenCalledTimes(3);
    expect(d.render).not.toHaveBeenCalled();
  });
  it("a save of the words that fails once is tried again in place, without listening again", async () => {
    const saveWords = vi.fn(async () => {}).mockRejectedValueOnce(new Error("blip"));
    const d = deps({ saveWords });
    expect(await runReelFinish(payload, d)).toBe("done");
    expect(d.listen).toHaveBeenCalledTimes(1);
    expect(saveWords).toHaveBeenCalledTimes(2);
  });
});
