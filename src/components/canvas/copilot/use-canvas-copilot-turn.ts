"use client";

import { useCallback, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useFlushAutosave } from "@/components/canvas/autosave-flush-context";
import { refreshCanvasTurnLinesSoon } from "@/hooks/queries/copilot-traces";
import { canvasCopilotKeys, threadWithMessages, updateCanvasThread, useConfirmCanvasChanges, withPendingCanvasMessage } from "@/hooks/queries/canvas-copilot";
import type { CanvasCard, CanvasInstruction, InstructionResult } from "@/lib/canvas-copilot/instructions";
import type { Attachment, ThreadMessage } from "@/lib/journey/thread/schema";
import type { CanvasTurnEvent } from "@/lib/journey/thread/turn-events";
import { applyTurnEvent, NO_PROGRESS, type TurnProgress } from "@/lib/journey/thread/turn-progress";
import { canvasCopilotService, type CanvasThread, type CanvasTurnBody } from "@/services/canvas-copilot.service";
import { applyInstruction, failFrom, type ApplyDeps } from "./apply-instruction";

// The canvas copilot's turn in the browser (D574): send the message, carry out each instruction the
// answer streams, in order and exactly once, then tell the server what happened, so the thread never
// claims a change the canvas does not have (spec §11). The loop itself is pure and injected
// (carryOutTurn), so it is tested without a browser.

const COULD_NOT_ANSWER = "The copilot could not answer.";

/** A queue that a callback fills and a `for await` drains, in order. What was pushed before a
 *  failure is still handed out; the failure is thrown after it. */
export function eventQueue<T>() {
  const items: T[] = [];
  let ended = false;
  let failure: { error: unknown } | null = null;
  let wake: (() => void) | null = null;
  const notify = () => {
    wake?.();
    wake = null;
  };
  async function* drain(): AsyncGenerator<T> {
    for (;;) {
      if (items.length > 0) {
        yield items.shift() as T;
        continue;
      }
      if (failure) throw failure.error;
      if (ended) return;
      await new Promise<void>((resolve) => {
        wake = resolve;
      });
    }
  }
  return {
    push: (item: T) => {
      items.push(item);
      notify();
    },
    end: () => {
      ended = true;
      notify();
    },
    fail: (error: unknown) => {
      failure = { error };
      notify();
    },
    events: drain(),
  };
}

/** Reads a turn's events: each instruction is carried out, awaited, before the next is read, and its
 *  result kept in order. An apply that throws is recorded as a failure, never thrown. Resolves with
 *  the stored thread from `state`; throws on `error` or an answer that ends without one. */
export async function consumeTurn(
  events: AsyncIterable<CanvasTurnEvent>,
  apply: (i: CanvasInstruction) => Promise<InstructionResult>,
): Promise<{ messages: ThreadMessage[]; results: InstructionResult[] }> {
  const results: InstructionResult[] = [];
  for await (const event of events) {
    if (event.type === "instruction") {
      try {
        results.push(await apply(event.instruction));
      } catch (e) {
        results.push(failFrom(e));
      }
    } else if (event.type === "state") {
      return { messages: event.messages, results };
    } else if (event.type === "error") {
      throw new Error(event.message || COULD_NOT_ANSWER);
    }
  }
  throw new Error(COULD_NOT_ANSWER);
}

/** The card this turn's instructions were stored on: the newest canvas card, while it is still
 *  unconfirmed and holds as many instructions as were carried out. Null otherwise. */
function cardToConfirm(messages: ThreadMessage[], results: InstructionResult[]): string | null {
  const newest = messages.findLast((m) => m.card?.kind === "canvas");
  const card = newest?.card as CanvasCard | undefined;
  if (!newest || !card || card.results !== null || card.instructions.length !== results.length) return null;
  return newest.id;
}

export type TurnLoop = {
  /** Saves the canvas now (useFlushAutosave). */
  flush: () => Promise<void>;
  /** Sends the turn; calls `onEvent` with each event line as it is read. */
  stream: (onEvent: (event: CanvasTurnEvent) => void) => Promise<unknown>;
  apply: (i: CanvasInstruction) => Promise<InstructionResult>;
  /** Each event the moment it is read, ahead of the instructions being carried out (the status line). */
  onEvent?: (event: CanvasTurnEvent) => void;
  /** The stored thread, once the turn is over. */
  land: (messages: ThreadMessage[]) => void | Promise<void>;
  /** Reports the results for the card with this id. */
  confirm: (messageId: string, results: InstructionResult[]) => Promise<unknown>;
};

/** One turn, start to end: save the canvas so the server reads it fresh (performance rule 10), send,
 *  carry out the instructions as they stream, land the stored thread, save again so what is
 *  confirmed is saved, then confirm the turn's card. */
export async function carryOutTurn(loop: TurnLoop): Promise<void> {
  await loop.flush();
  const queue = eventQueue<CanvasTurnEvent>();
  // Read and carried out side by side: words reach the status line while an instruction is still
  // being applied. The reading never rejects; its failure reaches the loop through the queue.
  void loop
    .stream((event) => {
      loop.onEvent?.(event);
      queue.push(event);
    })
    .then(queue.end, queue.fail);
  const { messages, results } = await consumeTurn(queue.events, loop.apply);
  await loop.land(messages);
  if (results.length === 0) return;
  await loop.flush();
  const cardId = cardToConfirm(messages, results);
  if (cardId) await loop.confirm(cardId, results);
}

/** What the status line shows after an event: steps and words fold in; once the thread has landed
 *  the reply is in it, so nothing more is shown. */
export function canvasProgressAfter(progress: TurnProgress, event: CanvasTurnEvent): TurnProgress {
  switch (event.type) {
    case "step":
    case "text":
    case "reset":
      return applyTurnEvent(progress, event);
    case "state":
    case "error":
      return NO_PROGRESS;
    case "instruction":
      return progress;
  }
}

/** What the composer sends. `images` are pictures already uploaded (uploadImage). */
export type CanvasTurnInput = {
  text: string;
  images: Attachment[];
  scriptFile: { name: string; text: string } | null;
  openNodeId: string | null;
  selectedIds: string[];
  mentionedIds: string[];
};

const bodyOf = (input: CanvasTurnInput, sessionId: string): CanvasTurnBody => ({
  ...input,
  sessionId,
  images: input.images.map(({ id, name, url }) => ({ id, name, url: url ?? "" })),
});

/** The canvas copilot's turn. `deps` carry the instructions out on this canvas (built by the panel);
 *  `sessionId` is the session that holds the canvas. One turn at a time: a send while one runs is
 *  ignored, and a turn is never retried, since a retry would carry its instructions out twice. */
export function useCanvasCopilotTurn(canvasId: string, deps: ApplyDeps, sessionId: string) {
  const queryClient = useQueryClient();
  const flushAutosave = useFlushAutosave();
  const confirm = useConfirmCanvasChanges(canvasId);
  const [progress, setProgress] = useState<TurnProgress>(NO_PROGRESS);
  // Set at once, not on the next render, so a double press cannot send twice.
  const inFlight = useRef(false);

  const mutation = useMutation({
    retry: false,
    mutationFn: async (input: CanvasTurnInput) => {
      const key = canvasCopilotKeys.thread(canvasId);
      // The person's message shows at once; a read in flight would put the older thread back over it.
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<CanvasThread>(key);
      if (previous) queryClient.setQueryData<CanvasThread>(key, withPendingCanvasMessage(previous, input.text, input.images));
      let landed = false;
      try {
        await carryOutTurn({
          flush: flushAutosave,
          stream: (onEvent) => canvasCopilotService.turn(canvasId, bodyOf(input, sessionId), onEvent),
          apply: (i) => applyInstruction(i, deps),
          onEvent: (event) => setProgress((current) => canvasProgressAfter(current, event)),
          land: async (messages) => {
            landed = true;
            await updateCanvasThread(queryClient, canvasId, (t) => threadWithMessages(t, messages));
          },
          confirm: (messageId, results) => confirm.mutateAsync({ messageId, sessionId, results }),
        });
      } catch (e) {
        // Before the thread landed, the pending message goes; either way, show what is really stored
        // (the server may have kept the message before it failed).
        if (!landed && previous) queryClient.setQueryData(key, previous);
        void queryClient.invalidateQueries({ queryKey: key });
        throw e;
      } finally {
        inFlight.current = false;
        setProgress(NO_PROGRESS);
        // The turn's trace (D521), for the Turns list when it is on screen.
        refreshCanvasTurnLinesSoon(queryClient, canvasId);
      }
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : COULD_NOT_ANSWER),
  });

  const { mutate } = mutation;
  const send = useCallback(
    (input: CanvasTurnInput) => {
      if (inFlight.current) return;
      inFlight.current = true;
      mutate(input);
    },
    [mutate],
  );

  return { send, progress, busy: mutation.isPending };
}
