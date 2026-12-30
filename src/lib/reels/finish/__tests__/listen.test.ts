import { describe, expect, it, vi } from "vitest";
import { TranscribeError } from "@/lib/transcribe/elevenlabs";
import { FinalFinishFailure } from "../errors";
import { listenToClip } from "../listen";

const heard = { language: "en", words: [{ t: "Hi", s: 0, e: 0.3, p: 0.99 }], characterCost: 12, providerUsd: 0.01 };

describe("listening to a clip", () => {
  it("gives the words with their times", async () => {
    const log = vi.fn();
    expect(await listenToClip("https://files/clip.mp4", { transcribe: async () => heard, log })).toEqual([{ text: "Hi", start: 0, end: 0.3 }]);
    // Its cost is charged to nobody (D723), so it is at least written down.
    expect(log).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ words: 1, characterCost: 12, providerUsd: 0.01 }));
  });
  it("a clip with no speech has no words", async () => {
    const transcribe = async () => { throw new TranscribeError("no-speech", true, "no words"); };
    expect(await listenToClip("u", { transcribe, log: vi.fn() })).toEqual([]);
  });
  it("an error the service answered with is final: it is never asked again", async () => {
    const transcribe = async () => { throw new TranscribeError("failed", true, "422: bad file"); };
    await expect(listenToClip("u", { transcribe, log: vi.fn() })).rejects.toBeInstanceOf(FinalFinishFailure);
  });
  it("a request that never reached the service may be tried again", async () => {
    const transcribe = async () => { throw new TranscribeError("failed", false, "network: reset"); };
    const failure = await listenToClip("u", { transcribe, log: vi.fn() }).catch((e) => e);
    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(FinalFinishFailure);
  });
  it("an error of any other kind may have come after the service answered: final", async () => {
    const transcribe = async () => { throw new Error("terminated"); };
    await expect(listenToClip("u", { transcribe, log: vi.fn() })).rejects.toBeInstanceOf(FinalFinishFailure);
  });
});
