import "server-only";
import { ASTRA_MODEL_ID } from "@/lib/ai-models/text-models";
import type { getRunningInputs, setRunningInputs } from "@/lib/db/generations";
import type { RecordFor } from "@/lib/generations/record-for";
import { SEEDANCE_SKILL_VERSION } from "@/prompts/seedance-skill";
import { CLIP_FAILED, CLIP_PROMPT_RESULT } from "../constants";
import type { ClipRewriteRecord, ClipStep, ClipWriter } from "../schema";
import type { ClipRewrite, rewriteClipPrompt } from "./rewrite";
import { readClipSteps } from "./rows";

// D744 — the background step between the press and Seedance. It asks for the rewrite, keeps on the
// run the prompt that will be sent (and who wrote it), then starts the clip, once. The run already
// holds the builder's prompt, so whatever goes wrong here the clip is still made from that.
// Nothing here can ask Seedance twice: the clip is started under one idempotency key for the run.

export type ClipPromptPayload = {
  generationId: string; modelId: string; prompt: string; referenceUrls: string[];
  params: Record<string, unknown>; recordFor: RecordFor;
  /** The same clip without its first picture, the storyboard sheet (D745). Only when a sheet is sent. */
  withoutFirst?: { prompt: string; referenceUrls: string[] };
};

export type ClipPromptDeps = {
  rewrite: typeof rewriteClipPrompt;
  getInputs: typeof getRunningInputs;
  saveInputs: typeof setRunningInputs;
  /** Starts video-generate for this run, under one key for the run: a second call starts nothing more. */
  startVideo: (video: { generationId: string; modelId: string; prompt: string; referenceUrls: string[]; params: Record<string, unknown>; mockMode: false; withoutFirst?: ClipPromptPayload["withoutFirst"] }) => Promise<void>;
  /** Fails the run and gives its credits back (the generation webhook's "failed"). */
  fail: (generationId: string, error: string) => Promise<void>;
  log: (message: string, data?: Record<string, unknown>) => void;
};

const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * The longest one read, write or start is waited for. A task killed for running too long gets no
 * failure hook (Trigger.dev calls none after maxDuration), so no step here may hang: each gives up
 * by itself and the step is handled as failed. Two reads, the rewrite's own two minutes, two saves,
 * two starts and the failing of the run come to under four minutes, inside the task's five.
 */
export const CLIP_PROMPT_STEP_MS = 15_000;

function within<T>(work: Promise<T>, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} did not answer`)), CLIP_PROMPT_STEP_MS); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** One more try after a failure. Only for what is safe to do twice. */
async function twice<T>(work: () => Promise<T>, what: string): Promise<T> {
  try {
    return await within(work(), what);
  } catch {
    return within(work(), what);
  }
}

/** What the run keeps once the prompt is decided: the prompt to send, both steps, and the rewrite's record. */
function decided(inputs: Record<string, unknown>, builderPrompt: string, rewrite: ClipRewrite, writer: ClipWriter): Record<string, unknown> {
  const steps: ClipStep[] = [{ key: "prompt", result: CLIP_PROMPT_RESULT[writer] }, { key: "clip", result: null }];
  const record: ClipRewriteRecord = {
    model: ASTRA_MODEL_ID, skill: SEEDANCE_SKILL_VERSION, outcome: rewrite.outcome, reason: rewrite.reason,
    builderPrompt, seconds: rewrite.seconds, usage: rewrite.usage,
  };
  return { ...inputs, prompt: writer === "rewrite" && rewrite.outcome === "used" ? rewrite.prompt : builderPrompt, steps, rewrite: record };
}

/** `sent` is who wrote the prompt the clip was started with; "nothing" when no clip was started. */
export async function runClipPrompt(payload: ClipPromptPayload, deps: ClipPromptDeps): Promise<{ sent: ClipWriter | "nothing" }> {
  const { generationId, prompt: builderPrompt } = payload;
  const failRun = () => within(deps.fail(generationId, CLIP_FAILED), "failing the run").catch(() => undefined);

  // The run first, before anything is paid for. A read that failed is not a run that is gone: it is
  // tried once more, and then the run is failed and refunded. No clip is started on a run whose
  // state is not known.
  let inputs: Record<string, unknown> | null;
  try {
    inputs = await twice(() => deps.getInputs(generationId), "reading the run");
  } catch (e) {
    deps.log("the run could not be read: it is failed and refunded, nothing was spent", { generationId, error: reasonOf(e) });
    await failRun();
    return { sent: "nothing" };
  }
  if (!inputs) {
    deps.log("the run is gone or no longer running: no rewrite is asked for and no clip is started", { generationId });
    return { sent: "nothing" };
  }

  let rewrite: ClipRewrite;
  try {
    rewrite = await deps.rewrite({ builderPrompt, referenceUrls: payload.referenceUrls, recordFor: payload.recordFor });
  } catch (e) {
    rewrite = { outcome: "failed", reason: "error", seconds: 0, usage: null };
    deps.log("the rewrite threw", { generationId, error: reasonOf(e) });
  }
  deps.log("prompt rewrite", { generationId, outcome: rewrite.outcome, reason: rewrite.reason, seconds: rewrite.seconds });

  let writer: ClipWriter = rewrite.outcome === "used" ? "rewrite" : "own";
  let running: boolean;
  try {
    running = await within(deps.saveInputs(generationId, decided(inputs, builderPrompt, rewrite, writer)), "keeping the prompt");
  } catch (e) {
    // The prompt kept and the prompt sent must be the same text: the run still holds the builder's.
    deps.log("the prompt could not be kept; the app's own prompt is sent", { generationId, error: reasonOf(e) });
    writer = "own";
    running = await within(deps.saveInputs(generationId, decided(inputs, builderPrompt, rewrite, "own")), "keeping the prompt").catch(() => true);
  }
  // The run stopped running while its prompt was written (it was failed and refunded): a clip now would be paid for by nobody.
  if (!running) {
    deps.log("the run stopped running while its prompt was written: no clip is started", { generationId });
    return { sent: "nothing" };
  }

  const video = {
    generationId, modelId: payload.modelId, prompt: writer === "rewrite" && rewrite.outcome === "used" ? rewrite.prompt : builderPrompt,
    referenceUrls: payload.referenceUrls, params: payload.params, mockMode: false as const,
    ...(payload.withoutFirst ? { withoutFirst: payload.withoutFirst } : {}),
  };
  try {
    // Tried twice: the start carries one key for the run, so a first try that did reach the other
    // side is not a second clip (the task file makes the key).
    await twice(() => deps.startVideo(video), "starting the clip");
  } catch (e) {
    deps.log("the clip could not be started: the run is failed and refunded", { generationId, error: reasonOf(e) });
    await failRun();
    return { sent: "nothing" };
  }
  return { sent: writer };
}

/** After the task has died: fails the run unless its clip step was already written (Seedance may be working). */
export async function failIfClipNotStarted(generationId: string, deps: Pick<ClipPromptDeps, "getInputs" | "fail">): Promise<void> {
  const inputs = await deps.getInputs(generationId);
  if (!inputs) return;
  if (readClipSteps(inputs).some((s) => s.key === "clip")) return;
  await deps.fail(generationId, CLIP_FAILED);
}
