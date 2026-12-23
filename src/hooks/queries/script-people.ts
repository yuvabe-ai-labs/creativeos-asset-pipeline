"use client";

import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { scriptPeopleService } from "@/services/script-people.service";

// D687 — loaded ONCE per canvas by the canvas itself; every prompt node reads the cache. A failed
// read leaves the switches on their unsure default (on), never off.
export const scriptPeopleKeys = {
  canvas: (canvasId: string) => ["script-people", canvasId] as const,
};

const query = (canvasId: string) => ({
  queryKey: scriptPeopleKeys.canvas(canvasId),
  queryFn: () => scriptPeopleService.list(canvasId),
  staleTime: Infinity,
});

export function useLoadScriptPeople(canvasId: string) {
  return useQuery({ ...query(canvasId), enabled: !!canvasId, retry: 1 });
}

/** Read the cache: never fetches. */
export function useScriptPeople(canvasId: string) {
  return useQuery({ ...query(canvasId), enabled: false }).data;
}

/** After a script lands on the canvas or a cast member is linked to an avatar. */
export function useRefreshScriptPeople(canvasId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    () => queryClient.invalidateQueries({ queryKey: scriptPeopleKeys.canvas(canvasId) }),
    [queryClient, canvasId],
  );
}
