"use client";

import { useEffect, useMemo, useRef, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { CopilotText } from "@/components/copilot/copilot-text";
import { REPLY_CHIP_CLASS } from "@/components/copilot/reply-chip";
import { ThreadMessageItem } from "@/components/journey/thread-message";
import { ThreadStatusLines } from "@/components/journey/thread-status-lines";
import type { useCanvasThread } from "@/hooks/queries/canvas-copilot";
import type { ThreadMessage } from "@/lib/journey/thread/schema";
import type { TurnProgress } from "@/lib/journey/thread/turn-progress";
import { CanvasOpening } from "./canvas-opening";
import type { PanelOffer } from "./use-guided-notes";

/** What the line says while the copilot is thinking, before or between the steps it names. */
const WORKING = "Working on it…";

/** The choices under the newest reply: the card the turn left after it does not hide them. */
function latestSuggestions(messages: ThreadMessage[]): string[] {
  const last = messages.findLast((m) => m.card?.kind !== "canvas");
  return last?.role === "assistant" ? last.suggestions : [];
}

/** The opening, before the first turn shown and after it stored first (spec §7): the stored row says
 *  so, since a long thread's oldest message in view is not always it. */
const isOpening = (m: ThreadMessage) => m.opening === true;

/** The canvas thread itself, as the brand KB copilot draws its own (kb-copilot.tsx): loading, the
 *  opening, the messages, and while a turn runs the reply so far or the line naming what it does. */
export function CanvasThreadView({ thread, busy, progress, canvas, traceOf, onSuggest, offer = null }: {
  thread: ReturnType<typeof useCanvasThread>;
  busy: boolean;
  progress: TurnProgress;
  canvas: NonNullable<ComponentProps<typeof ThreadMessageItem>["canvas"]>;
  traceOf: (messageId: string) => ReactNode;
  /** Null when this session cannot ask: the choices are not drawn. */
  onSuggest: ((text: string) => void) | null;
  /** A chip of the panel's own beside the reply's choices ("Start it again" after a stopped run). */
  offer?: PanelOffer | null;
}) {
  const state = thread.data;
  const draft = progress.text;
  const step = progress.step;
  const working = useMemo(() => [{ text: step ?? WORKING, state: "running" as const }], [step]);
  const suggestions = state ? latestSuggestions(state.messages) : [];

  const end = useRef<HTMLDivElement>(null);
  const count = state?.messages.length ?? 0;
  // The view follows the reply as it grows, as it follows a new message.
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [count, busy, draft.length, step]);

  return (
    <ScrollArea className="min-h-0 flex-1">
      {thread.isPending && (
        <div className="flex flex-col gap-2 p-4" aria-label="Loading the copilot">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      )}
      {thread.isError && !state && (
        <div className="flex flex-col items-start gap-3 p-4">
          <p className="text-sm text-muted-foreground">The copilot could not be loaded.</p>
          <Button variant="outline" size="sm" onClick={() => thread.refetch()}>Try again</Button>
        </div>
      )}
      {state && (
        <>
          <ol className="flex flex-col gap-4 p-4" aria-live="polite">
            {state.opening && state.messages.length === 0 && <li><CanvasOpening line={state.opening} /></li>}
            {state.messages.map((m) =>
              isOpening(m) ? (
                <li key={m.id}><CanvasOpening line={m.content} /></li>
              ) : (
                <ThreadMessageItem key={m.id} message={m} canvas={canvas} footer={traceOf(m.id)} />
              ),
            )}
            {/* While a turn runs (D514): the reply as it is being written, in the place the stored
                message will take, or else a line naming what the copilot is doing. */}
            {busy && draft && (
              <li className="flex flex-col items-start gap-2" aria-live="off"><CopilotText content={draft} /></li>
            )}
            {busy && !draft && <li><ThreadStatusLines lines={working} live /></li>}
          </ol>
          {/* Under the newest reply, so the choices sit right below the question they answer. */}
          {!busy && onSuggest && (suggestions.length > 0 || offer) && (
            <div aria-label="Suggestions" className="-mt-1 flex flex-wrap gap-1.5 px-4 pb-4">
              {suggestions.map((s) => (
                <Button key={s} variant="outline" size="xs" className={REPLY_CHIP_CLASS} onClick={() => onSuggest(s)}>
                  {s}
                </Button>
              ))}
              {offer && (
                <Button variant="outline" size="xs" className={REPLY_CHIP_CLASS} onClick={() => onSuggest(offer.send)}>
                  {offer.label}
                </Button>
              )}
            </div>
          )}
        </>
      )}
      <div ref={end} />
    </ScrollArea>
  );
}
