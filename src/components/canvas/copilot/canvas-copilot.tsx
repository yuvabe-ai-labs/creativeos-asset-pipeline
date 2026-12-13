"use client";

import { memo, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { toast } from "sonner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useFlushAutosave } from "@/components/canvas/autosave-flush-context";
import { useCanvasStore, useCanvasStoreApi } from "@/components/canvas/canvas-store-provider";
import { useClientId } from "@/components/canvas/client-id-context";
import { JourneyPanelShell } from "@/components/journey/journey-panel-shell";
import { DeveloperSwitch } from "@/components/journey/traces/developer-switch";
import { ReplyTrace } from "@/components/journey/traces/reply-trace";
import { TurnList } from "@/components/journey/traces/turn-list";
import { useCanvasThread, useClearCanvasThread, useUndoCanvasChange } from "@/hooks/queries/canvas-copilot";
import { useAnyFocusViewOpen } from "@/hooks/use-focus-view-open";
import { useTurnLines } from "@/hooks/queries/copilot-traces";
import { useCopilotDeveloper } from "@/hooks/use-copilot-developer";
import { undoState, type CanvasCard, type UndoState } from "@/lib/canvas-copilot/instructions";
import { composerContext } from "@/lib/canvas-copilot/panel";
import { changedFields, fieldKey, fieldValuesOf, undoInstruction } from "./apply-instruction";
import { CanvasCopilotComposer } from "./canvas-copilot-composer";
import { ClearChatButton } from "./clear-chat-button";
import { CanvasThreadView } from "./canvas-thread-view";
import { CANVAS_FOLD_KEY } from "./copilot-dock-context";
import { useCanvasApplyDeps } from "./use-canvas-apply-deps";
import { useCanvasCopilotTurn } from "./use-canvas-copilot-turn";
import { useGuidedNotes } from "./use-guided-notes";

/** The copilot docked on the left of the canvas editor (D606, spec §4): the same panel as on the
 *  brand KB and a script, with the canvas's own saved thread (D602). It acts only for a person with
 *  Generate, in the session that holds the canvas (`canAsk`); anyone else reads the thread and is
 *  told why they cannot ask (`whyNot`). Memoised, with primitive props: the editor re-renders on
 *  every drag frame, and the thread must not re-render with it. */
export const CanvasCopilot = memo(function CanvasCopilot({ canvasId, sessionId, canAsk, whyNot }: {
  canvasId: string;
  /** The client the canvas belongs to (the thread's links are built by the server, D602). */
  clientSlug: string;
  /** The session that holds the canvas: every write names it (spec §11). */
  sessionId: string;
  canAsk: boolean;
  whyNot: string | null;
}) {
  const clientId = useClientId();
  const storeApi = useCanvasStoreApi();
  const nodeOpen = useAnyFocusViewOpen();
  const flushAutosave = useFlushAutosave();
  const thread = useCanvasThread(canvasId);
  const guided = useGuidedNotes({ canvasId, sessionId, canAsk, thread });
  const deps = useCanvasApplyDeps(canvasId, guided.onNote);
  const turn = useCanvasCopilotTurn(canvasId, deps, sessionId);
  const recordUndo = useUndoCanvasChange(canvasId);
  const [undoing, setUndoing] = useState(false);
  // "Clear chat" (D609). Not while anything could still write to the thread (a turn, a guided run's
  // notes), and not while a node's panel is open: its dialogs sit under the raised dock (D606), so the
  // confirm would open hidden. A primitive from the store, so a drag frame does not re-render this.
  const clear = useClearCanvasThread(canvasId);
  const runLive = useCanvasStore((s) => Boolean(s.playbookRun));
  const [cleared, setCleared] = useState(0);
  const onClear = () =>
    clear.mutate({ sessionId }, {
      // A chip the person took off comes back with the fresh chat.
      onSuccess: () => setCleared((n) => n + 1),
      onError: (e) => toast.error(e instanceof Error && e.message ? e.message : "Could not clear the chat."),
    });

  const cardOf = (messageId: string): CanvasCard | null => {
    const card = thread.data?.messages.find((m) => m.id === messageId)?.card;
    return card?.kind === "canvas" ? card : null;
  };
  // Undo (spec §5.2): read against the field as it is now; only a session that may change the
  // canvas is offered it. Only the fields the thread's cards changed are watched, as strings, so the
  // panel re-renders when one of them changes and not when a node is dragged.
  const wanted = useMemo(() => changedFields(thread.data?.messages ?? []), [thread.data]);
  const fieldNow = useCanvasStore(useShallow((s) => fieldValuesOf(s.nodes, wanted)));
  const canvas = {
    busy: turn.busy || undoing || recordUndo.isPending,
    undo: (messageId: string, index: number): UndoState => {
      const card = cardOf(messageId);
      const instruction = card?.instructions[index];
      if (!card || instruction?.kind !== "set_field") return "none";
      const state = undoState(card, index, fieldNow[fieldKey(instruction.nodeId, instruction.field)] ?? null);
      return state === "available" && !canAsk ? "none" : state;
    },
    // The editor puts the field back (and marks and shows it, as a change does), the canvas is saved,
    // then the thread records it: only an undo that really happened is recorded.
    onUndo: async (messageId: string, index: number) => {
      const instruction = cardOf(messageId)?.instructions[index];
      if (!canAsk || instruction?.kind !== "set_field") return;
      setUndoing(true);
      try {
        const result = await undoInstruction(instruction, deps);
        if (!result.ok) {
          toast.error(result.reason);
          return;
        }
        await flushAutosave();
        await recordUndo.mutateAsync({ messageId, sessionId, index });
      } catch (e) {
        toast.error(e instanceof Error && e.message ? e.message : "Could not record the undo.");
      } finally {
        setUndoing(false);
      }
    },
  };

  // The developer switch (turn traces, D521): off, nothing below is read or shown.
  const [developer, setDeveloper] = useCopilotDeveloper();
  const [view, setView] = useState<"chat" | "turns">("chat");
  const turnLines = useTurnLines(clientId, developer, canvasId);
  const lineByMessage = useMemo(
    () => new Map((turnLines.data ?? []).flatMap((l) => (l.messageId ? [[l.messageId, l] as const] : []))),
    [turnLines.data],
  );
  const traceOf = (messageId: string) => {
    const line = developer ? lineByMessage.get(messageId) : undefined;
    return line ? <ReplyTrace clientId={clientId} canvasId={canvasId} line={line} /> : undefined;
  };

  // A suggestion is a message of its own, about what the person has in front of them now.
  const suggest = (text: string) => {
    const context = composerContext(storeApi.getState());
    turn.send({
      text, images: [], scriptFile: null, mentionedIds: [],
      openNodeId: context.openNodeId,
      selectedIds: context.openNodeId ? [] : context.nodes.map((n) => n.id),
    });
  };

  return (
    // The dock (Task 13 reads it too). `nokey` is React Flow's class for "not the canvas's keys", so
    // Backspace on an Undo button never deletes the selected nodes; canvas.tsx's own shortcuts check
    // isInsideCopilotDock. `contents` keeps the shell a flex child of the editor's row.
    <div data-copilot-dock className="nokey contents">
    <JourneyPanelShell
      foldKey={CANVAS_FOLD_KEY}
      placement="canvas"
      // A node's detail panel and its overlay sit at z-50 (portaled to <body>); while one is open the
      // dock rises above the overlay, so it is never dimmed and a press on it never reaches the overlay.
      // Only then: at z-60 the dock would cover its own tooltips (z-50 portals).
      className={nodeOpen ? "lg:z-[60]" : undefined}
      narrow="hidden"
      waitingLine={null}
      busy={turn.busy}
      actions={
        <>
          {canAsk && <ClearChatButton disabled={turn.busy || runLive || nodeOpen || clear.isPending} onConfirm={onClear} />}
          <DeveloperSwitch checked={developer} onChange={setDeveloper} />
        </>
      }
    >
      {developer && (
        <Tabs value={view} onValueChange={(v) => setView(v as "chat" | "turns")} className="border-b border-border px-4 py-2">
          <TabsList>
            <TabsTrigger value="chat">Chat</TabsTrigger>
            <TabsTrigger value="turns">Turns</TabsTrigger>
          </TabsList>
        </Tabs>
      )}
      {developer && view === "turns" ? (
        <TurnList clientId={clientId} canvasId={canvasId} />
      ) : (
        <CanvasThreadView thread={thread} busy={turn.busy} progress={turn.progress} canvas={canvas} traceOf={traceOf} onSuggest={canAsk ? suggest : null} offer={guided.offer} />
      )}
      {canAsk ? (
        <CanvasCopilotComposer
          canvasId={canvasId}
          sessionId={sessionId}
          busy={turn.busy || clear.isPending || !thread.data}
          resetKey={cleared}
          onSend={(input, onError) => turn.send(input, { onError })}
        />
      ) : (
        <p className="border-t border-border p-4 text-sm text-muted-foreground">{whyNot}</p>
      )}
    </JourneyPanelShell>
    </div>
  );
});
