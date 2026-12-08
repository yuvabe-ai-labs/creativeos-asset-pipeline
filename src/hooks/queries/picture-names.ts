"use client";

import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { pictureNamesService, type PictureName, type PictureNames } from "@/services/picture-names.service";

// D620 — what a canvas's unnamed pictures are called (their card names), through TanStack Query.
// Loaded ONCE per canvas by the canvas itself (useLoadPictureNames); every node reads the cache
// (usePictureName), so a canvas of 300 nodes makes one request. A multishot write merges the names
// it used into the cache from its own response (useMergePictureNames): nothing is polled.
export const pictureNameKeys = {
  canvas: (canvasId: string) => ["picture-names", canvasId] as const,
};

const query = (canvasId: string) => ({
  queryKey: pictureNameKeys.canvas(canvasId),
  queryFn: () => pictureNamesService.list(canvasId),
  // Names change only when a write adds one, and that write updates the cache itself.
  staleTime: Infinity,
});

/** The one load, from the canvas. A failed read just leaves pictures with their own names. */
export function useLoadPictureNames(canvasId: string) {
  return useQuery({ ...query(canvasId), enabled: !!canvasId, retry: 1 });
}

/** The name a picture would show if nobody named it, read from the cache: never fetches. */
export function usePictureName(canvasId: string): (url: string | undefined) => PictureName | undefined {
  const { data } = useQuery({ ...query(canvasId), enabled: false });
  return useCallback((url) => (url ? data?.[url] : undefined), [data]);
}

/** Adds the names a write just used, without a refetch. */
export function useMergePictureNames(canvasId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    (names: PictureNames | undefined) => {
      if (!names || Object.keys(names).length === 0) return;
      queryClient.setQueryData<PictureNames>(pictureNameKeys.canvas(canvasId), (prev: PictureNames | undefined) => ({ ...(prev ?? {}), ...names }));
    },
    [queryClient, canvasId],
  );
}
