"use client";

import { skipToken, useQuery, type QueryClient } from "@tanstack/react-query";
import { copilotTracesService } from "@/services/copilot-traces.service";

// Copilot turn traces through TanStack Query (D521). Read only while the developer switch is on, and
// never polled: the list is refreshed once after each turn this browser sends. A canvas's thread
// (D573) keeps its own turns, read when the hooks are given its id.

export const copilotTraceKeys = {
  all: (clientId: string) => ["copilot-traces", clientId] as const,
  list: (clientId: string) => [...copilotTraceKeys.all(clientId), "list"] as const,
  detail: (clientId: string, id: string) => [...copilotTraceKeys.all(clientId), "detail", id] as const,
  canvasAll: (canvasId: string) => ["copilot-traces", "canvas", canvasId] as const,
  canvasList: (canvasId: string) => [...copilotTraceKeys.canvasAll(canvasId), "list"] as const,
  canvasDetail: (canvasId: string, id: string) => [...copilotTraceKeys.canvasAll(canvasId), "detail", id] as const,
};

/** The recent turns, one line each: the client's, or the canvas's when `canvasId` is given. Nothing
 *  is fetched while `enabled` is false. */
export function useTurnLines(clientId: string, enabled: boolean, canvasId?: string) {
  return useQuery({
    queryKey: canvasId ? copilotTraceKeys.canvasList(canvasId) : copilotTraceKeys.list(clientId),
    queryFn: () => copilotTracesService.lines(clientId, canvasId),
    enabled,
  });
}

/** One turn's whole trace, fetched when it is opened. A trace never changes, so it is never re-read. */
export function useTurnTrace(clientId: string, id: string | null, canvasId?: string) {
  return useQuery({
    queryKey: canvasId ? copilotTraceKeys.canvasDetail(canvasId, id ?? "") : copilotTraceKeys.detail(clientId, id ?? ""),
    queryFn: id ? () => copilotTracesService.trace(clientId, id, canvasId) : skipToken,
    staleTime: Infinity,
  });
}

/** How long after a turn ends its trace is looked for: the server keeps it only once the answer has
 *  gone, so a read at the very moment the turn ends would usually miss it. */
const TRACE_SETTLE_MS = 1500;

const refreshSoon = (queryClient: QueryClient, queryKey: readonly unknown[]) =>
  setTimeout(() => void queryClient.invalidateQueries({ queryKey }), TRACE_SETTLE_MS);

/** Refreshes the Turns list after a turn. Only a list on screen is re-read (switch on). */
export function refreshTurnLinesSoon(queryClient: QueryClient, clientId: string): void {
  refreshSoon(queryClient, copilotTraceKeys.list(clientId));
}

/** The same, for a canvas's thread. */
export function refreshCanvasTurnLinesSoon(queryClient: QueryClient, canvasId: string): void {
  refreshSoon(queryClient, copilotTraceKeys.canvasList(canvasId));
}
