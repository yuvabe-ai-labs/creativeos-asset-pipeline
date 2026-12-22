"use client";

import { useCallback, useState } from "react";
import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useFlushAutosave } from "@/components/canvas/autosave-flush-context";
import { refreshCanvasTurnLinesSoon } from "@/hooks/queries/copilot-traces";
import { canvasCopilotKeys, threadWithMessages, updateCanvasThread, useConfirmCanvasChanges, withPendingCanvasMessage } from "@/hooks/queries/canvas-copilot";
import type { CanvasCard, CanvasInstruction, InstructionResult } from "@/lib/canvas-copilot/instructions";
import type { Attachment, PointedCard, ThreadMessage } from "@/lib/journey/thread/schema";
import type { CanvasTurnEvent } from "@/lib/journey/thread/turn-events";
import { applyTurnEvent, NO_PROGRESS, type TurnProgress } from "@/lib/journey/thread/turn-progress";
import { canvasCopilotService, type CanvasThread, type CanvasTurnBody } from "@/services/canvas-copilot.service";
import { applyInstruction, failFrom, type ApplyDeps } from "./apply-instruction";

// The canvas copilot's turn in the browser (D603): send the message, carry out each instruction the
// answer streams, in order and exactly once, then tell the server what happened, so the thread never
// claims a change the canvas does not have (spec §11). The loop itself is pure and injected
// (carryOutTurn), so it is tested without a browser.

const COULD_NOT_ANSWER = "The copilot could not answer.";
/** A turn that failed after the canvas was sent changes: it did not fail to do anything. */
export const STOPPED_PARTWAY = "The copilot stopped partway; the thread shows what reached the canvas.";

/** What the toast says when a turn fails: its own words, unless instructions had already reached the
 *  editor, when "could not answer" would read as nothing happened. */
export function turnFailure(e: unknown, instructionsSent: number): Error {
  if (instructionsSent > 0) return new Error(STOPPED_PARTWAY);
  return e instanceof Error && e.message ? e : new Error(COULD_NOT_ANSWER);
}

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

/** JSON with every object's keys sorted: a stored card comes back from jsonb and the schema with
 *  its keys in another order than they were streamed in. */
function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v);
}

/** The card this turn's instructions were stored on: the newest canvas card, while it is still
 *  unconfirmed and holds exactly the instructions this turn received. Null otherwise, so a card of
 *  another turn that landed after this one is never confirmed with this turn's results (review fix). */
export function cardToConfirm(messages: ThreadMessage[], instructions: CanvasInstruction[]): string | null {
  const newest = messages.findLast((m) => m.card?.kind === "canvas");
  const card = newest?.card as CanvasCard | undefined;
  if (!newest || !card || card.results !== null) return null;
  return canonicalJson(card.instructions) === canonicalJson(instructions) ? newest.id : null;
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
  // What this turn was sent, to find its own card afterwards.
  const instructions: CanvasInstruction[] = [];
  // Read and carried out side by side: words reach the status line while an instruction is still
  // being applied. The reading never rejects; its failure reaches the loop through the queue.
  void loop
    .stream((event) => {
      loop.onEvent?.(event);
      if (event.type === "instruction") instructions.push(event.instruction);
      queue.push(event);
    })
    .then(queue.end, queue.fail);
  const { messages, results } = await consumeTurn(queue.events, loop.apply);
  await loop.land(messages);
  if (results.length === 0) return;
  await loop.flush();
  const cardId = cardToConfirm(messages, instructions);
  if (cardId) await loop.confirm(cardId, results);
}

/** What the status line shows after an event: steps and words fold in. The last line (`state` or
 *  `error`) leaves it as it is: it is read while queued instructions may still be being applied, so
 *  the line stays until the thread lands (`land`) or the turn ends. */
export function canvasProgressAfter(progress: TurnProgress, event: CanvasTurnEvent): TurnProgress {
  switch (event.type) {
    case "step":
    case "text":
    case "reset":
      return applyTurnEvent(progress, event);
    case "state":
    case "error":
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
  /** The chips the message box showed, for the message while it is in flight (D647). The server
   *  stores its own from the ids above; this is never sent. */
  pointed?: PointedCard | null;
};

const bodyOf = (input: CanvasTurnInput, sessionId: string): CanvasTurnBody => ({
  text: input.text,
  scriptFile: input.scriptFile,
  openNodeId: input.openNodeId,
  selectedIds: input.selectedIds,
  mentionedIds: input.mentionedIds,
  sessionId,
  images: input.images.map(({ id, name, url }) => ({ id, name, url: url ?? "" })),
});

/** The canvas copilot's turn. `deps` carry the instructions out on this canvas (built by the panel);
 *  `sessionId` is the session that holds the canvas. One turn per canvas at a time, whichever mount of
 *  the panel started it: the turn is found by its mutation key, so a panel closed and opened again
 *  mid-turn is busy too (review fix). A send while one runs is ignored, and a turn is never retried,
 *  since a retry would carry its instructions out twice. */
export function useCanvasCopilotTurn(canvasId: string, deps: ApplyDeps, sessionId: string) {
  const queryClient = useQueryClient();
  const flushAutosave = useFlushAutosave();
  const confirm = useConfirmCanvasChanges(canvasId);
  const [progress, setProgress] = useState<TurnProgress>(NO_PROGRESS);
  const mutationKey = canvasCopilotKeys.turn(canvasId);
  const busy = useIsMutating({ mutationKey }) > 0;

  const { mutate } = useMutation({
    mutationKey,
    retry: false,
    mutationFn: async (input: CanvasTurnInput) => {
      const key = canvasCopilotKeys.thread(canvasId);
      // The person's message shows at once; a read in flight would put the older thread back over it.
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<CanvasThread>(key);
      if (previous) queryClient.setQueryData<CanvasThread>(key, withPendingCanvasMessage(previous, input.text, input.images, input.pointed ?? null));
      let landed = false;
      let sent = 0;
      try {
        await carryOutTurn({
          flush: flushAutosave,
          stream: (onEvent) => canvasCopilotService.turn(canvasId, bodyOf(input, sessionId), onEvent),
          apply: (i) => applyInstruction(i, deps),
          onEvent: (event) => {
            if (event.type === "instruction") sent += 1;
            setProgress((current) => canvasProgressAfter(current, event));
          },
          land: async (messages) => {
            landed = true;
            setProgress(NO_PROGRESS);
            await updateCanvasThread(queryClient, canvasId, (t) => threadWithMessages(t, messages));
          },
          confirm: (messageId, results) => confirm.mutateAsync({ messageId, sessionId, results }),
        });
      } catch (e) {
        // Before the thread landed, the pending message goes; either way, show what is really stored
        // (the server may have kept the message before it failed).
        if (!landed && previous) queryClient.setQueryData(key, previous);
        void queryClient.invalidateQueries({ queryKey: key });
        throw turnFailure(e, sent);
      } finally {
        setProgress(NO_PROGRESS);
        // The turn's trace (D521), for the Turns list when it is on screen.
        refreshCanvasTurnLinesSoon(queryClient, canvasId);
      }
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : COULD_NOT_ANSWER),
  });

  /** `onError` hears a turn that failed: `partway` when the canvas had already been sent changes, so
   *  the message must not be offered again as if nothing happened. */
  const send = useCallback(
    (input: CanvasTurnInput, options?: { onError?: (partway: boolean) => void }) => {
      // Read from the cache, not the last render: a mutation is pending the moment `mutate` returns,
      // so a double press cannot send twice either.
      if (queryClient.isMutating({ mutationKey: canvasCopilotKeys.turn(canvasId) }) > 0) return;
      mutate(input, { onError: (e) => options?.onError?.(e.message === STOPPED_PARTWAY) });
    },
    [queryClient, canvasId, mutate],
  );

  return { send, progress, busy };
}
