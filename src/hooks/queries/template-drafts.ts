"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { templateDraftsService } from "@/services/template-drafts.service";
import { isNotFound } from "@/services/read-json";
import type { DraftStatus } from "@/lib/templates/draft/types";
import { isDraftLive } from "@/lib/templates/draft/view";

// Admin › Templates: the reading of one video into a concept draft (D650), through TanStack
// Query (D300). The keys are built here and nowhere else.
export const templateDraftKeys = {
  status: (jobId: string) => ["template-draft", jobId] as const,
};

/** How often a live reading is asked about (shared by every reading that is followed this way). */
export const READING_POLL_MS = 1500;

/** A reading is lost only when it can no longer be found. A check that failed for any other
 *  reason (a blip, a deploy) says nothing about the reading, which is still running and paid for. */
export const isDraftLost = (error: unknown) => isNotFound(error);

/** When to check again: while the reading is live, through failed checks, until it is lost. */
export function pollWhileLive(live: boolean, error: unknown): number | false {
  return !isDraftLost(error) && live ? READING_POLL_MS : false;
}

export function draftPollMs(data: DraftStatus | undefined, error: unknown): number | false {
  return pollWhileLive(isDraftLive(data), error);
}

export const retryDraftStatus = (failures: number, error: unknown) => !isDraftLost(error) && failures < 1;

/** A reading's status, line and (once it succeeds) draft. Polled until the reading ends. */
export function useConceptDraftStatus(jobId: string | null) {
  return useQuery({
    queryKey: templateDraftKeys.status(jobId ?? ""),
    queryFn: () => templateDraftsService.status(jobId!),
    enabled: Boolean(jobId),
    refetchInterval: (q) => draftPollMs(q.state.data, q.state.error),
    retry: retryDraftStatus,
  });
}

export function useStartConceptDraft() {
  return useMutation({ mutationFn: templateDraftsService.start });
}

export function useUploadConceptClip() {
  return useMutation({
    mutationFn: ({ file, onProgress }: { file: File; onProgress?: (percent: number) => void }) => templateDraftsService.uploadClip(file, onProgress),
  });
}
