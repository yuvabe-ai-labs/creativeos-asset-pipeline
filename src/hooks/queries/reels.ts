"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { reelsService, type DrawBody, type ShotTextChange, type StartReelsBody } from "@/services/reels.service";
import { sketchCredits } from "@/lib/reels/cost";
import { isIdeasLive } from "@/lib/reels/ideas/view";
import type { IdeasJobInput } from "@/lib/reels/ideas/types";
import { isReelLive } from "@/lib/reels/rules";
import type { Reel, ReelRow } from "@/lib/reels/schema";
import { PANEL_MODEL_ID } from "@/lib/scripts/visualise/constants";
import { useCreditSettings, useImageModels, useModelPrice } from "./ai-models";
import { pollWhileLive, retryDraftStatus } from "./template-drafts";

// Reels from a template through TanStack Query (D300). The keys are built here and nowhere else.
export const reelKeys = {
  ideas: (clientId: string, jobId: string) => ["reels", clientId, "ideas", jobId] as const,
  list: (clientId: string) => ["reels", clientId, "list"] as const,
  all: () => ["reels", "all"] as const,
  batch: (clientId: string, batchId: string) => ["reels", clientId, "batch", batchId] as const,
};

/** How often a screen with a reel being written or drawn looks again. */
export const REELS_POLL_MS = 4000;

/** When to look again: only while something on screen is still being written or drawn. */
export function reelsPollMs(reels: readonly { status: Reel["status"] }[] | undefined): number | false {
  return reels?.some(isReelLive) ? REELS_POLL_MS : false;
}

export function useStartIdeas(clientId: string) {
  return useMutation({ mutationFn: (body: IdeasJobInput) => reelsService.startIdeas(clientId, body) });
}

/** A writing's status, line and (once it succeeds) ideas. Polled until the writing ends. */
export function useIdeasStatus(clientId: string, jobId: string | null) {
  return useQuery({
    queryKey: reelKeys.ideas(clientId, jobId ?? ""),
    queryFn: () => reelsService.ideasStatus(clientId, jobId!),
    enabled: Boolean(jobId),
    refetchInterval: (q) => pollWhileLive(isIdeasLive(q.state.data), q.state.error),
    retry: retryDraftStatus,
  });
}

export function useStartReels(clientId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: StartReelsBody) => reelsService.start(clientId, body),
    onSuccess: ({ batchId }) => {
      void queryClient.invalidateQueries({ queryKey: reelKeys.list(clientId) });
      void queryClient.invalidateQueries({ queryKey: reelKeys.all() });
      return queryClient.invalidateQueries({ queryKey: reelKeys.batch(clientId, batchId) });
    },
  });
}

export function useReels(clientId: string, { enabled = true, initialData }: { enabled?: boolean; initialData?: ReelRow[] } = {}) {
  return useQuery({
    queryKey: reelKeys.list(clientId),
    queryFn: async () => (await reelsService.list(clientId)).reels,
    enabled,
    initialData,
    refetchInterval: (q) => reelsPollMs(q.state.data),
  });
}

export function useAllReels({ enabled = true, initialData }: { enabled?: boolean; initialData?: ReelRow[] } = {}) {
  return useQuery({
    queryKey: reelKeys.all(),
    queryFn: async () => (await reelsService.listAll()).reels,
    enabled,
    initialData,
    refetchInterval: (q) => reelsPollMs(q.state.data),
  });
}

/** The reels started together, with their shots. Followed while any is being written or drawn. */
export function useBatch(clientId: string, batchId: string, initialData?: Reel[]) {
  return useQuery({
    queryKey: reelKeys.batch(clientId, batchId),
    queryFn: async () => (await reelsService.batch(clientId, batchId)).reels,
    initialData,
    refetchInterval: (q) => reelsPollMs(q.state.data),
  });
}

/** Puts one change of a shot's words into a page of reels. The same array back when nothing changed. */
export function withShotText(reels: Reel[], change: ShotTextChange): Reel[] {
  const reel = reels.find((r) => r.id === change.reelId);
  const shot = reel?.shots.find((s) => s.id === change.shotId);
  if (!reel || !shot || shot.text[change.key] === change.value) return reels;
  return reels.map((r) => r !== reel ? r : {
    ...r, shots: r.shots.map((s) => (s !== shot ? s : { ...s, text: { ...s.text, [change.key]: change.value } })),
  });
}

/** Saves one of a shot's words. Shown at once; put back if the save fails. */
export function useSaveShotText(clientId: string, batchId: string) {
  const queryClient = useQueryClient();
  const key = reelKeys.batch(clientId, batchId);
  return useMutation({
    mutationFn: (change: ShotTextChange) => reelsService.saveShotText(clientId, change),
    onMutate: async (change) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<Reel[]>(key);
      if (before) queryClient.setQueryData<Reel[]>(key, withShotText(before, change));
      return { before };
    },
    onError: (_e, _change, context) => {
      if (context?.before) queryClient.setQueryData<Reel[]>(key, context.before);
    },
  });
}

export function useDrawReel(clientId: string, batchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reelId, ...body }: DrawBody & { reelId: string }) => reelsService.draw(clientId, reelId, body),
    onSettled: () => queryClient.invalidateQueries({ queryKey: reelKeys.batch(clientId, batchId) }),
  });
}

/** Removes a reel: from its page, and from both lists. */
export function useRemoveReel(clientId: string, batchId?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reelId: string) => reelsService.remove(clientId, reelId),
    onSuccess: (_data, reelId) => {
      // Its page loses it at once, without asking again: a page left with no reel would read as not found.
      if (batchId) queryClient.setQueryData<Reel[]>(reelKeys.batch(clientId, batchId), (reels: Reel[] | undefined) => reels?.filter((r) => r.id !== reelId));
      void queryClient.invalidateQueries({ queryKey: reelKeys.list(clientId) });
      return queryClient.invalidateQueries({ queryKey: reelKeys.all() });
    },
  });
}

/** One sketch's credits for a product with this many pictures, from the session's one catalog
 *  query. Null while the price is not known. */
export function useSketchCredits(pictureCount: number): number | null {
  const images = useImageModels();
  const { price } = useModelPrice(PANEL_MODEL_ID);
  const settings = useCreditSettings();
  return sketchCredits(images, price, settings, pictureCount);
}
