"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { templateDraftsService } from "@/services/template-drafts.service";
import { isDraftLive } from "@/lib/templates/draft/view";

// Admin › Templates: the reading of one video into a concept draft (D650), through TanStack
// Query (D300). The keys are built here and nowhere else.
export const templateDraftKeys = {
  status: (jobId: string) => ["template-draft", jobId] as const,
};

const DRAFT_POLL_MS = 1500;

/** A reading's status, line and (once it succeeds) draft. Polled until the reading ends. */
export function useConceptDraftStatus(jobId: string | null) {
  return useQuery({
    queryKey: templateDraftKeys.status(jobId ?? ""),
    queryFn: () => templateDraftsService.status(jobId!),
    enabled: Boolean(jobId),
    // A reading that can no longer be found stops the polling: the page shows it as failed.
    refetchInterval: (q) => (q.state.status !== "error" && isDraftLive(q.state.data) ? DRAFT_POLL_MS : false),
    retry: 1,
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
