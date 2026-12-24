import { JOB_LIVE_STATUSES } from "@/lib/jobs/types";
import type { StatusLine } from "@/lib/journey/thread/schema";
import { PAGE_FAILED, PAGE_NO_PICTURES, PAGE_STEPS } from "../constants";
import type { PageStatus } from "./types";

// What the Add product screen shows of a page read. Pure.

/** The lines for a page read: finished steps stay, the current one moves. There is a line from the
 *  first moment ("Starting…" while the start request is in flight or the job has not answered). */
export function pageLines(status: PageStatus | undefined, starting: boolean): StatusLine[] {
  if (starting || !status) return [{ text: "Starting…", state: "running" }];
  if (status.status === "failed") return [{ text: status.error ?? PAGE_FAILED, state: "failed" }];
  if (status.status === "succeeded") {
    const n = status.pictures?.length ?? 0;
    if (n === 0) return [{ text: PAGE_NO_PICTURES, state: "done" }];
    return [{ text: n === 1 ? "1 picture from the page. Tick it to use it." : `${n} pictures from the page. Tick the ones to use.`, state: "done" }];
  }
  const at = PAGE_STEPS.findIndex((s) => s.now === status.phase);
  if (at < 0) return [{ text: status.phase || "Starting…", state: "running" }];
  return [
    ...PAGE_STEPS.slice(0, at).map((s): StatusLine => ({ text: s.done, state: "done" })),
    { text: PAGE_STEPS[at].now, state: "running" },
  ];
}

export const isPageLive = (status: PageStatus | undefined) => !status || JOB_LIVE_STATUSES.has(status.status);
