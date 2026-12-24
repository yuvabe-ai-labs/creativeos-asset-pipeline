"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { StatusLine } from "@/lib/journey/thread/schema";
import { PULL_FAILED } from "@/lib/templates/constants";
import { isPulling, isPullLive, pullLines } from "@/lib/templates/pull/view";
import { isDraftLost } from "@/hooks/queries/template-drafts";
import { useClipPullStatus, useStartClipPull } from "@/hooks/queries/template-pulls";

/** Getting a concept's video: from a pin link, or an upload that is only measured. The pull's job
 *  id lives in the address (`?pull=`), so opening the page again mid-pull, or after it finished and
 *  before it was read, lands on the same pull. `clear` forgets it. */
export function useClipPull() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const jobId = params.get("pull");
  const [problem, setProblem] = useState<string | null>(null);
  const [fromPin, setFromPin] = useState(true); // an upload has no pin steps; a page opened again does not know, and shows them
  const start = useStartClipPull();
  const status = useClipPullStatus(jobId);
  const data = status.data;

  function run(input: Parameters<typeof start.mutate>[0], pin: boolean) {
    setProblem(null);
    setFromPin(pin);
    start.mutate(input, {
      onSuccess: ({ jobId: next }) => {
        // The address as it is now, not as it was when the pull was asked for: a reading may have set `?job=` since.
        const keep = new URLSearchParams(window.location.search);
        keep.set("pull", next);
        router.replace(`${pathname}?${keep}`, { scroll: false });
      },
      onError: (e) => setProblem(e.message),
    });
  }

  function clear() {
    setProblem(null);
    const keep = new URLSearchParams(params.toString());
    keep.delete("pull");
    const rest = keep.toString();
    router.replace(rest ? `${pathname}?${rest}` : pathname, { scroll: false });
  }

  const lost = Boolean(jobId) && isDraftLost(status.error); // the pull can no longer be found
  const failed = problem !== null || lost || data?.status === "failed";
  const pulled = data?.status === "succeeded" ? data.pulled : null;
  const pulling = isPulling({ starting: start.isPending, failed, pulled, following: Boolean(jobId), live: isPullLive(data) });

  let lines: StatusLine[] = [];
  if (problem !== null) lines = [{ text: problem, state: "failed" }];
  else if (lost) lines = [{ text: PULL_FAILED, state: "failed" }];
  else if (start.isPending || jobId) lines = pullLines(start.isPending ? undefined : data, fromPin);

  return {
    pullPin: (pinUrl: string) => run({ pinUrl }, true),
    pullUpload: (clipUrl: string) => run({ clipUrl }, false),
    /** The pull being followed; a page applies each pull's video once. */
    jobId,
    lines, pulling, failed, pulled, clear,
  };
}
