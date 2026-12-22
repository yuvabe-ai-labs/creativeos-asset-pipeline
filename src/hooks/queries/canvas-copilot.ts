"use client";

import { queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { GuidedNote, InstructionResult } from "@/lib/canvas-copilot/instructions";
import { pendingUserMessage, type Attachment, type PointedCard, type ThreadMessage } from "@/lib/journey/thread/schema";
import { canvasCopilotService, type CanvasThread } from "@/services/canvas-copilot.service";

// A canvas's copilot thread through TanStack Query (D602). One read per canvas when the panel opens,
// never polled (performance rules 1 and 3): only the session that holds the canvas writes to it, and
// every write below answers with what is stored, which goes straight into the cache.

export const canvasCopilotKeys = {
  all: (canvasId: string) => ["canvas-copilot", canvasId] as const,
  thread: (canvasId: string) => [...canvasCopilotKeys.all(canvasId), "thread"] as const,
  /** The turn in flight: a mutation key, so every mount of the panel sees one running (review fix). */
  turn: (canvasId: string) => [...canvasCopilotKeys.all(canvasId), "turn"] as const,
};

/** How long a read thread is shown without asking again, when the panel is opened again. */
const THREAD_STALE_MS = 30_000;

export function canvasThreadOptions(canvasId: string) {
  return queryOptions({
    queryKey: canvasCopilotKeys.thread(canvasId),
    queryFn: () => canvasCopilotService.thread(canvasId),
    staleTime: THREAD_STALE_MS,
  });
}

export function useCanvasThread(canvasId: string) {
  return useQuery({ ...canvasThreadOptions(canvasId), enabled: Boolean(canvasId) });
}

/** The thread with the person's message already in it, shown while the turn is in flight. */
export function withPendingCanvasMessage(thread: CanvasThread, text: string, images: Attachment[], pointed: PointedCard | null = null): CanvasThread {
  return { ...thread, messages: [...thread.messages, pendingUserMessage(text, images, pointed)] };
}

/** The thread with one stored message (a card just confirmed or undone) in place of its old copy. */
export function withMessage(thread: CanvasThread, message: ThreadMessage): CanvasThread {
  return { ...thread, messages: thread.messages.map((m) => (m.id === message.id ? message : m)) };
}

/** The thread as stored. The opening is shown only while nothing is, as the thread route says. */
export function threadWithMessages(previous: CanvasThread | undefined, messages: ThreadMessage[]): CanvasThread {
  return { messages, opening: messages.length > 0 ? null : (previous?.opening ?? null) };
}

/** Puts what a write answered with into the thread. A read already in flight started before the
 *  write was stored, so it is cancelled first: landing late, it would put the older thread back. */
export async function updateCanvasThread(queryClient: QueryClient, canvasId: string, update: (thread: CanvasThread | undefined) => CanvasThread | undefined): Promise<void> {
  const queryKey = canvasCopilotKeys.thread(canvasId);
  await queryClient.cancelQueries({ queryKey });
  queryClient.setQueryData<CanvasThread>(queryKey, update);
}

const putMessage = (queryClient: QueryClient, canvasId: string, message: ThreadMessage) =>
  updateCanvasThread(queryClient, canvasId, (t) => (t ? withMessage(t, message) : t));

/** After a failed write, show what is really stored. */
const reread = (queryClient: QueryClient, canvasId: string) =>
  void queryClient.invalidateQueries({ queryKey: canvasCopilotKeys.thread(canvasId) });

/** The editor reports what it did with a turn's instructions (D603). Sent once: a retry could only
 *  be refused (the first report wins). */
export function useConfirmCanvasChanges(canvasId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, sessionId, results }: { messageId: string; sessionId: string; results: InstructionResult[] }) =>
      canvasCopilotService.applied(canvasId, messageId, { sessionId, results }),
    retry: false,
    onSuccess: ({ message }) => putMessage(queryClient, canvasId, message),
    onError: () => reread(queryClient, canvasId),
  });
}

/** Records a field the editor has just put back (undoInstruction), so Undo is offered once. */
export function useUndoCanvasChange(canvasId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, sessionId, index }: { messageId: string; sessionId: string; index: number }) =>
      canvasCopilotService.undo(canvasId, messageId, { sessionId, index }),
    onSuccess: ({ message }) => putMessage(queryClient, canvasId, message),
    onError: () => reread(queryClient, canvasId),
  });
}

/** The thread the moment "Clear chat" succeeds (D609): no messages. The opening line comes from the
 *  re-read that follows (the thread route words it for an empty thread). */
export function clearedThread(previous: CanvasThread | undefined): CanvasThread {
  return { messages: [], opening: previous?.opening ?? null };
}

/** "Clear chat" (D609): the thread empties for everyone on the canvas. Sent once, never retried. On
 *  success the cache empties at once, then the thread is read again for its opening line; on failure
 *  it is read again, so a failed clear never shows as an empty thread (performance rule 13). */
export function useClearCanvasThread(canvasId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ sessionId }: { sessionId: string }) => canvasCopilotService.clear(canvasId, { sessionId }),
    retry: false,
    onSuccess: async () => {
      await updateCanvasThread(queryClient, canvasId, clearedThread);
      reread(queryClient, canvasId);
    },
    onError: () => reread(queryClient, canvasId),
  });
}

/** A guided run's step, left in the thread (D604). */
export function usePostGuidedNote(canvasId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ sessionId, note }: { sessionId: string; note: GuidedNote }) => canvasCopilotService.note(canvasId, { sessionId, note }),
    onSuccess: ({ messages }) => updateCanvasThread(queryClient, canvasId, (t) => threadWithMessages(t, messages)),
    onError: () => reread(queryClient, canvasId),
  });
}
