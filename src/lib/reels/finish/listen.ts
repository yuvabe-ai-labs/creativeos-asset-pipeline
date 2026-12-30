import { TranscribeError, type transcribeUrl } from "@/lib/transcribe/elevenlabs";
import type { HeardWord } from "../schema";
import { FinalFinishFailure } from "./errors";

// What was said in a clip, and when (D723). The app's own speech service (D730), asked directly:
// a finish is free, so no credits are reserved and nothing is charged. The cost is logged.

type Heard = Awaited<ReturnType<typeof transcribeUrl>>;

/** The clip's words with their times. None for a clip with no speech. An error the service answered
 *  with is final (it may have billed, rule 12), and so is any error of an unknown kind, which may have
 *  come after the answer; only one known never to have reached the service may be tried again. */
export async function listenToClip(url: string, deps: { transcribe: (url: string) => Promise<Heard>; log: (message: string, data?: Record<string, unknown>) => void }): Promise<HeardWord[]> {
  try {
    const heard = await deps.transcribe(url);
    deps.log("[reel-finish] listened to the clip, charged to nobody", { words: heard.words.length, language: heard.language, characterCost: heard.characterCost, providerUsd: heard.providerUsd });
    return heard.words.map((w) => ({ text: w.t, start: w.s, end: w.e }));
  } catch (e) {
    if (e instanceof TranscribeError && e.reason === "no-speech") return [];
    if (e instanceof TranscribeError && e.answered) throw new FinalFinishFailure(`the speech service answered with an error: ${e.message}`);
    if (e instanceof TranscribeError) throw e;
    throw new FinalFinishFailure(`listening failed, perhaps after the service answered: ${e instanceof Error ? e.message : String(e)}`);
  }
}
