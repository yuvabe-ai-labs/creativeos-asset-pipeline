"use client";

import { useQuery } from "@tanstack/react-query";
import { voPlacementService } from "@/services/vo-placement.service";

// D640 — who a Multishot's script puts on screen, for the speaker list. One read when its focus
// view opens; the keys are built here and nowhere else.
export const voPlacementKeys = {
  detail: (nodeId: string) => ["vo-placement", nodeId] as const,
};

/** Showing only: the request works out the same placement again on the server when it is sent. */
export function useVoPlacement(nodeId: string) {
  return useQuery({
    queryKey: voPlacementKeys.detail(nodeId),
    queryFn: () => voPlacementService.get(nodeId),
    staleTime: 60_000,
  });
}
