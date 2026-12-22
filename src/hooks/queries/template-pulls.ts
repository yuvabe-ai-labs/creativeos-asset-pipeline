"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { templatePullsService } from "@/services/template-pulls.service";
import type { PullStatus } from "@/lib/templates/pull/types";
import { isPullLive } from "@/lib/templates/pull/view";
import { pollWhileLive, retryDraftStatus } from "./template-drafts";

// Admin › Templates: getting a concept's video (spec §4), through TanStack Query (D300). The keys
// are built here and nowhere else. Followed like a reading: the same polling and retry rules.
export const templatePullKeys = {
  status: (jobId: string) => ["template-pull", jobId] as const,
};

export function pullPollMs(data: PullStatus | undefined, error: unknown): number | false {
  return pollWhileLive(isPullLive(data), error);
}

/** A pull's status, line and (once it succeeds) what it got. Polled until the pull ends. */
export function useClipPullStatus(jobId: string | null) {
  return useQuery({
    queryKey: templatePullKeys.status(jobId ?? ""),
    queryFn: () => templatePullsService.status(jobId!),
    enabled: Boolean(jobId),
    refetchInterval: (q) => pullPollMs(q.state.data, q.state.error),
    retry: retryDraftStatus,
  });
}

export function useStartClipPull() {
  return useMutation({ mutationFn: templatePullsService.start });
}
