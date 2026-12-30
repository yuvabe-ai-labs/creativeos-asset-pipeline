import { ThreadStatusLines } from "@/components/journey/thread-status-lines";
import type { StatusLine } from "@/lib/journey/thread/schema";
import { FINISH_STEP_KEYS, FINISH_STEP_LABEL } from "@/lib/reels/constants";
import type { ClipFinish } from "@/lib/reels/schema";

/** A finish's steps as status lines: a step with its result is done, the one without is running.
 *  Before the first step is written, the first one is shown as running. */
export function finishLines(finish: ClipFinish): StatusLine[] {
  if (finish.steps.length === 0) return [{ text: FINISH_STEP_LABEL[FINISH_STEP_KEYS[0]].now, state: "running" }];
  return finish.steps.map((step): StatusLine =>
    step.result === null
      ? { text: FINISH_STEP_LABEL[step.key].now, state: "running" }
      : { text: `${FINISH_STEP_LABEL[step.key].done} · ${step.result}`, state: "done" });
}

/** What is being done to finish a clip (D730): the same lines as everywhere else work is shown. */
export function FinishLines({ finish }: { finish: ClipFinish }) {
  return <ThreadStatusLines lines={finishLines(finish)} live />;
}
