import { ThreadStatusLines } from "@/components/journey/thread-status-lines";
import type { StatusLine } from "@/lib/journey/thread/schema";
import { CLIP_STEP_LABEL } from "@/lib/reels/constants";
import type { ClipStep } from "@/lib/reels/schema";

/** A clip's steps as status lines (D744): a step with its result is done, the one without is running.
 *  A clip that keeps no steps (Happy Wan, a test clip, one made before prompts were rewritten) is
 *  simply being made. */
export function clipLines(steps: readonly ClipStep[]): StatusLine[] {
  if (steps.length === 0) return [{ text: CLIP_STEP_LABEL.clip.now, state: "running" }];
  return steps.map((step): StatusLine =>
    step.result === null
      ? { text: CLIP_STEP_LABEL[step.key].now, state: "running" }
      : { text: `${CLIP_STEP_LABEL[step.key].done} · ${step.result}`, state: "done" });
}

/** What is being done to make a clip: the same lines a finish shows (finish-lines.tsx). */
export function ClipLines({ steps }: { steps: readonly ClipStep[] }) {
  return <ThreadStatusLines lines={clipLines(steps)} live />;
}
