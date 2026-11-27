"use client";

import { useEffect, useRef } from "react";
import { useIsMutating, useQueryClient } from "@tanstack/react-query";
import { useCanvasStore, useCanvasStoreApi } from "@/components/canvas/canvas-store-provider";
import { canvasCopilotKeys, usePostGuidedNote, type useCanvasThread } from "@/hooks/queries/canvas-copilot";
import { guidedNote, restartMessage, restartOffer, stoppedRun } from "@/lib/canvas-copilot/guided";
import type { GuidedNote } from "@/lib/canvas-copilot/instructions";

/** The chip the panel adds under the newest line: its words, and the message it sends. */
export type PanelOffer = { label: string; send: string };

const RESTART_LABEL = "Start it again";

/** The guided run's side of the panel (D575, spec §5.1): the lines code writes for the run go to the
 *  thread through the notes route, and a run the thread started that no longer runs (the canvas was
 *  reloaded mid-run) is said to have stopped, once per thread, with a chip to start it again. Only
 *  the session that holds the canvas (`canAsk`) writes notes or is offered the chip. */
export function useGuidedNotes({ canvasId, sessionId, canAsk, thread }: {
  canvasId: string;
  sessionId: string;
  canAsk: boolean;
  thread: ReturnType<typeof useCanvasThread>;
}): { onNote: (note: GuidedNote) => void; offer: PanelOffer | null } {
  const storeApi = useCanvasStoreApi();
  const queryClient = useQueryClient();
  const live = useCanvasStore((s) => s.playbookRun) ?? null;
  const postNote = usePostGuidedNote(canvasId);

  // A note made while a turn is in flight (a run starts inside its turn) waits for the turn to end:
  // the server keeps the person's message first and the reply last, so a note sent now would land
  // between them, and its thread would replace the one showing the message in flight. Held notes
  // are then sent one after another, so they keep their order.
  const turnKey = canvasCopilotKeys.turn(canvasId);
  const turning = useIsMutating({ mutationKey: turnKey }) > 0;
  const held = useRef<GuidedNote[]>([]);
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const send = (note: GuidedNote) => {
    sending.current = sending.current.then(() => postNote.mutateAsync({ sessionId, note }).catch(() => undefined));
  };
  const onNote = (note: GuidedNote) => {
    if (queryClient.isMutating({ mutationKey: turnKey }) > 0) held.current.push(note);
    else send(note);
  };
  useEffect(() => {
    if (turning || held.current.length === 0) return;
    const notes = held.current;
    held.current = [];
    notes.forEach(send);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `send` reads only refs and the stable mutation
  }, [turning]);

  // Once, the first time this panel can read the thread and write to it. Later, between a run ending
  // here and its note landing, the thread would read as a stopped run: it is not looked at again.
  // A run in the store was made in this session (the panel remounted), so its end is the runner's to
  // note: only a reload, which empties the store, stops a run.
  const checked = useRef(false);
  const messages = thread.data?.messages;
  useEffect(() => {
    if (checked.current || !canAsk || !messages) return;
    checked.current = true;
    const run = storeApi.getState().playbookRun;
    const stopped = run ? null : stoppedRun(messages, run);
    if (stopped) postNote.mutate({ sessionId, note: guidedNote("stopped", stopped.label, [stopped.handle]) });
  }, [canAsk, messages, storeApi, postNote, sessionId]);

  const restart = canAsk && messages ? restartOffer(messages, live) : null;
  return { onNote, offer: restart ? { label: RESTART_LABEL, send: restartMessage(restart.shot) } : null };
}
