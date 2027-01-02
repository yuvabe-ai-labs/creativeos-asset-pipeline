"use client";

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { reelsService, type DrawBody, type ShotTextChange, type StartReelsBody } from "@/services/reels.service";
import { paramDefaults, type VideoModels } from "@/lib/ai-models/model-lists";
import { estimateAvatarImageCredits } from "@/lib/avatars/generation";
import { AVATAR_FRONT_ASPECT, SEEDANCE_FACE_MODEL_ID } from "@/lib/avatars/constants";
import { CLIP_MODEL_IDS, CLIP_SHAPES, type ClipModelId, clipResolution } from "@/lib/reels/clip/models";
import { clipCredits } from "@/lib/reels/clip/cost";
import { asResolutionString, isVideoAudioEnabled } from "@/lib/video-gen/cost";
import { sketchCredits } from "@/lib/reels/cost";
import { isIdeasLive } from "@/lib/reels/ideas/view";
import type { IdeasJobInput } from "@/lib/reels/ideas/types";
import { isReelFinishing, isReelLive, sameEndWords, sameFinishSettings } from "@/lib/reels/rules";
import type { ClipShape, ClipStatus, EndWords, FinishSettings, FinishStatus, MakeClipBody, Reel, ReelClip, ReelRow } from "@/lib/reels/schema";
import { PANEL_MODEL_ID } from "@/lib/scripts/visualise/constants";
import type { FinishAction } from "@/lib/reels/constants";
import { useCreditSettings, useImageModels, useModelPrice, useVideoModels } from "./ai-models";
import { pollWhileLive, retryDraftStatus } from "./template-drafts";

// Reels from a template through TanStack Query (D300). The keys are built here and nowhere else.
export const reelKeys = {
  ideas: (clientId: string, jobId: string) => ["reels", clientId, "ideas", jobId] as const,
  list: (clientId: string) => ["reels", clientId, "list"] as const,
  all: () => ["reels", "all"] as const,
  batch: (clientId: string, batchId: string) => ["reels", clientId, "batch", batchId] as const,
  /** `stamp` changes with each finish of the clip (its finished file's address), so the ranking a
   *  finish has just kept is read once more; nothing else ever reads it again. */
  finishPreview: (clientId: string, reelId: string, versionId: string, stamp: string) => ["reels", clientId, "finish-preview", reelId, versionId, stamp] as const,
};

/** How often a screen with a reel being written or drawn looks again. */
export const REELS_POLL_MS = 4000;

type Pollable = { status: Reel["status"]; clips?: readonly Pick<ReelClip, "status" | "finish">[]; clip?: ClipStatus | null; finish?: FinishStatus | null };

/** When to look again: only while something on screen is still being written, drawn, made as a
 *  clip, or finished (D728). A board carries its `clips`; a list row carries its newest `clip` and
 *  that clip's `finish`. */
export function reelsPollMs(reels: readonly Pollable[] | undefined): number | false {
  const live = (r: Pollable) => isReelLive(r) || r.clip === "making" || (r.clips?.some((c) => c.status === "making") ?? false)
    || (r.clip === "ready" && r.finish === "working") || (r.clips ? isReelFinishing({ clips: r.clips }) : false);
  return reels?.some(live) ? REELS_POLL_MS : false;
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

/** A reel's shots in this order, each numbered from 0 by its place; a shot not named is dropped.
 *  The same array back when the order is empty, repeats a shot, names one the reel lacks, or
 *  changes nothing. */
export function withShotOrder(reels: Reel[], reelId: string, order: string[]): Reel[] {
  const reel = reels.find((r) => r.id === reelId);
  if (!reel || order.length === 0 || new Set(order).size !== order.length) return reels;
  const byId = new Map(reel.shots.map((s) => [s.id, s]));
  if (!order.every((id) => byId.has(id))) return reels;
  if (order.length === reel.shots.length && order.every((id, i) => reel.shots[i].id === id)) return reels;
  const shots = order.map((id, position) => ({ ...byId.get(id)!, position }));
  return reels.map((r) => (r !== reel ? r : { ...r, shots }));
}

/** Adds a shot at a place, written from a note. The board looks again whether it worked or not. */
export function useAddShot(clientId: string, batchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reelId, ...body }: { reelId: string; at: number; note: string }) => reelsService.addShot(clientId, reelId, body),
    onSettled: () => queryClient.invalidateQueries({ queryKey: reelKeys.batch(clientId, batchId) }),
  });
}

/** Moves a shot. Shown at once; put back if it fails. */
export function useOrderShots(clientId: string, batchId: string) {
  const queryClient = useQueryClient();
  const key = reelKeys.batch(clientId, batchId);
  return useMutation({
    mutationFn: ({ reelId, order }: { reelId: string; order: string[] }) => reelsService.orderShots(clientId, reelId, order),
    onMutate: async ({ reelId, order }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<Reel[]>(key);
      if (before) queryClient.setQueryData<Reel[]>(key, withShotOrder(before, reelId, order));
      return { before };
    },
    onError: (_e, _vars, context) => {
      if (context?.before) queryClient.setQueryData<Reel[]>(key, context.before);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** Removes a shot: it leaves the board once the route says so, then the board looks again. */
export function useRemoveShot(clientId: string, batchId: string) {
  const queryClient = useQueryClient();
  const key = reelKeys.batch(clientId, batchId);
  return useMutation({
    mutationFn: ({ reelId, shotId }: { reelId: string; shotId: string }) => reelsService.removeShot(clientId, reelId, shotId),
    onSuccess: async (_data, { reelId, shotId }) => {
      // A poll already in flight must not bring the removed shot back for a moment.
      await queryClient.cancelQueries({ queryKey: key });
      const reels = queryClient.getQueryData<Reel[]>(key);
      const remaining = reels?.find((r) => r.id === reelId)?.shots.filter((s) => s.id !== shotId).map((s) => s.id);
      if (reels && remaining) queryClient.setQueryData<Reel[]>(key, withShotOrder(reels, reelId, remaining));
      return queryClient.invalidateQueries({ queryKey: key });
    },
  });
}

/** Rewrites a reel's lines to fit its shots. The board looks again whether it worked or not. */
export function useFlowReel(clientId: string, batchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reelId: string) => reelsService.flow(clientId, reelId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: reelKeys.batch(clientId, batchId) }),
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

/** Makes a reel's clip. The board, and both lists, look again whether it started or not. */
export function useMakeClip(clientId: string, batchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reelId, ...body }: MakeClipBody & { reelId: string }) => reelsService.makeClip(clientId, reelId, body),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: reelKeys.list(clientId) });
      void queryClient.invalidateQueries({ queryKey: reelKeys.all() });
      return queryClient.invalidateQueries({ queryKey: reelKeys.batch(clientId, batchId) });
    },
  });
}

/** What the preview of a reel's newest clip draws (D734): the caption words and the ranking. Read
 *  once per finish of a clip and kept; never polled, and never part of the board's own read, since
 *  the words are large (rule 8). */
export function useFinishPreview(clientId: string, reelId: string, versionId: string, stamp: string, enabled: boolean) {
  return useQuery({
    queryKey: reelKeys.finishPreview(clientId, reelId, versionId, stamp),
    queryFn: () => reelsService.finishPreview(clientId, reelId),
    enabled,
    staleTime: Infinity,
    retry: false,
  });
}

/** One reel's finish settings changed. The same array back when nothing changes (rule 4). */
export function withFinishSettings(reels: Reel[], reelId: string, settings: FinishSettings): Reel[] {
  const reel = reels.find((r) => r.id === reelId);
  if (!reel || sameFinishSettings(reel.finishSettings, settings)) return reels;
  return reels.map((r) => (r === reel ? { ...r, finishSettings: settings } : r));
}

/** What saving a reel's settings (its caption style and transition tiles) does to the board's reels: shown at once, put back if the save fails.
 *  Saves for one reel share a scope, so fast presses are saved one after another, in the order pressed. */
export function saveFinishSettingsOptions(queryClient: QueryClient, clientId: string, batchId: string, reelId: string) {
  const key = reelKeys.batch(clientId, batchId);
  return {
    scope: { id: `reels:${clientId}:finish-settings:${reelId}` },
    mutationFn: ({ reelId, settings }: { reelId: string; settings: FinishSettings }) => reelsService.saveFinishSettings(clientId, reelId, settings),
    onMutate: async ({ reelId, settings }: { reelId: string; settings: FinishSettings }) => {
      // An older read in flight would put the old style back (rule 10).
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<Reel[]>(key);
      if (before) queryClient.setQueryData<Reel[]>(key, withFinishSettings(before, reelId, settings));
      return { before };
    },
    onError: (_e: unknown, _vars: unknown, context: { before: Reel[] | undefined } | undefined) => {
      if (context?.before) queryClient.setQueryData<Reel[]>(key, context.before);
    },
  };
}

/** A press on a caption style or transition tile (D734, D739): the reel's whole settings, remembered on the reel at once. Nothing is made; only
 *  Finish again makes the file. */
export function useSaveFinishSettings(clientId: string, batchId: string, reelId: string) {
  const queryClient = useQueryClient();
  return useMutation(saveFinishSettingsOptions(queryClient, clientId, batchId, reelId));
}

/** One reel's end card words changed. The same array back when nothing changes (rule 4). */
export function withEndWords(reels: Reel[], reelId: string, words: EndWords | null): Reel[] {
  const reel = reels.find((r) => r.id === reelId);
  if (!reel || sameEndWords(reel.endWords, words)) return reels;
  return reels.map((r) => (r === reel ? { ...r, endWords: words } : r));
}

/** What saving a reel's end card words does to the board's reels (D742): shown at once. A save that
 *  fails puts back this reel's words only, and not over words saved after them. Saves for one reel
 *  share a scope, so they are kept in the order typed. */
export function saveEndWordsOptions(queryClient: QueryClient, clientId: string, batchId: string, reelId: string) {
  const key = reelKeys.batch(clientId, batchId);
  const wordsOf = (reelId: string) => queryClient.getQueryData<Reel[]>(key)?.find((r) => r.id === reelId)?.endWords ?? null;
  const put = (reelId: string, words: EndWords | null) => queryClient.setQueryData<Reel[]>(key, (reels: Reel[] | undefined) => reels && withEndWords(reels, reelId, words));
  return {
    scope: { id: `reels:${clientId}:end-words:${reelId}` },
    mutationFn: ({ reelId, words }: { reelId: string; words: EndWords }) => reelsService.saveEndWords(clientId, reelId, words),
    onMutate: async ({ reelId, words }: { reelId: string; words: EndWords }) => {
      // An older read in flight would put the old words back (rule 10).
      await queryClient.cancelQueries({ queryKey: key });
      const before = wordsOf(reelId);
      put(reelId, words);
      return { before };
    },
    onError: (_e: unknown, { reelId, words }: { reelId: string; words: EndWords }, context: { before: EndWords | null } | undefined) => {
      if (context && sameEndWords(wordsOf(reelId), words)) put(reelId, context.before);
    },
  };
}

/** The end card's words as a person corrected them (D742): kept on the reel. Nothing is made; only Finish again makes the file. */
export function useSaveEndWords(clientId: string, batchId: string, reelId: string) {
  const queryClient = useQueryClient();
  return useMutation(saveEndWordsOptions(queryClient, clientId, batchId, reelId));
}

/** Reads the board's reels again, and both lists: a logo saved for the brand finishes its waiting reels on the server (D742). */
export function useRefreshBatch(clientId: string, batchId: string) {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: reelKeys.list(clientId) });
    void queryClient.invalidateQueries({ queryKey: reelKeys.all() });
    return queryClient.invalidateQueries({ queryKey: reelKeys.batch(clientId, batchId) });
  }, [queryClient, clientId, batchId]);
}

/** A press under a reel's newest clip: Try again, or Finish again after its settings changed (D734).
 *  The board, and both lists, look again whether it started or not: a refusal means someone else
 *  already pressed, or the reel is no longer in the state the button was for. */
export function useFinishAction(clientId: string, batchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reelId, action }: { reelId: string; action: FinishAction }) => reelsService.finishAction(clientId, reelId, action),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: reelKeys.list(clientId) });
      void queryClient.invalidateQueries({ queryKey: reelKeys.all() });
      return queryClient.invalidateQueries({ queryKey: reelKeys.batch(clientId, batchId) });
    },
  });
}

/** Makes the reel's own picture of its person (Create avatar, Create again). The page's reels are
 *  read again: the reel's person and its cost have changed. */
export function useCreateReelAvatar(clientId: string, batchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reelId, ...body }: { reelId: string; description?: string }) => reelsService.createAvatar(clientId, reelId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: reelKeys.batch(clientId, batchId) }),
  });
}

export type ClipModelOption = { id: ClipModelId; label: string; limits: { min: number; max: number }; shapes: ClipShape[];
  /** The resolutions the model makes, as its catalog row lists them, and the one its row starts on. */
  resolutions: string[]; ownResolution?: string };

/** The clip models of the catalog, in clip order: the seconds each makes and the shapes it offers.
 *  The same reading the server prices with (clipPrice). */
export function clipModelsFrom(videoModels: Pick<VideoModels, "all">): ClipModelOption[] {
  return CLIP_MODEL_IDS.flatMap((id) => {
    const spec = videoModels.all.find((m) => m.id === id);
    if (!spec) return [];
    const duration = spec.params.find((p) => p.name === "duration")?.constraints;
    const limits = duration?.type === "slider" ? { min: duration.min, max: duration.max } : { min: 1, max: spec.maxDurationSeconds };
    const ratio = spec.params.find((p) => p.name === "ratio" || p.name === "aspect_ratio")?.constraints;
    const options = ratio?.type === "select" ? ratio.options : [];
    const res = spec.params.find((p) => p.name === "resolution")?.constraints;
    return [{ id, label: spec.label, limits, shapes: CLIP_SHAPES.map((s) => s.id).filter((s) => options.includes(s)), resolutions: res?.type === "select" ? [...res.options] : [], ownResolution: asResolutionString(paramDefaults(spec.params).resolution) }];
  });
}

export function useClipModels(): ClipModelOption[] {
  return clipModelsFrom(useVideoModels());
}

/** A clip's credits, from the session's one catalog query: the resolution chosen (as the server
 *  settles it, clipResolution), the model's own audio, the board's seconds and how many pictures go.
 *  Null while the price is not known. */
export function useClipCredits(modelId: ClipModelId, seconds: number, images: number, resolution?: string): number | null {
  const videoModels = useVideoModels();
  const { price } = useModelPrice(modelId);
  const settings = useCreditSettings();
  const spec = videoModels.get(modelId);
  if (!spec) return null;
  const defaults = paramDefaults(spec.params);
  const res = spec.params.find((p) => p.name === "resolution")?.constraints;
  const made = clipResolution(res?.type === "select" ? res.options : [], resolution, asResolutionString(defaults.resolution));
  return clipCredits(price, settings, {
    seconds, resolution: made, audioEnabled: isVideoAudioEnabled(defaults.audio), images,
  });
}

/** What making a reel's avatar costs: one front image on the Seedance-safe model. */
export function useAvatarCredits(): number | null {
  const images = useImageModels();
  const { price } = useModelPrice(SEEDANCE_FACE_MODEL_ID);
  const settings = useCreditSettings();
  return estimateAvatarImageCredits(images, price, { modelId: SEEDANCE_FACE_MODEL_ID, aspect: AVATAR_FRONT_ASPECT, referenceCount: 0 }, settings);
}
