import { JOB_LIVE_STATUSES } from "@/lib/jobs/types";
import type { StatusLine } from "@/lib/journey/thread/schema";
import { IDEAS_FAILED, IDEAS_STEPS } from "../constants";
import type { IdeasStatus } from "./types";

// What the page shows of ideas being written. Pure.

/** The lines for the writing: there is one from the moment of the press; finished steps stay, the
 *  current one moves; a failure shows its own sentence; nothing once the ideas are on the page. */
export function ideasLines(status: IdeasStatus | undefined, starting: boolean): StatusLine[] {
  if (starting) return [{ text: IDEAS_STEPS[0].now, state: "running" }];
  if (!status || status.status === "succeeded") return [];
  if (status.status === "failed") return [{ text: status.error ?? IDEAS_FAILED, state: "failed" }];
  const at = Math.max(0, IDEAS_STEPS.findIndex((s) => s.now === status.phase));
  return [
    ...IDEAS_STEPS.slice(0, at).map((s): StatusLine => ({ text: s.done, state: "done" })),
    { text: IDEAS_STEPS[at].now, state: "running" },
  ];
}

export const isIdeasLive = (status: IdeasStatus | undefined) => !!status && JOB_LIVE_STATUSES.has(status.status);
