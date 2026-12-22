"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useCanvasStore, useCanvasStoreApi } from "@/components/canvas/canvas-store-provider";
import { ThreadAttachmentChip } from "@/components/journey/thread-attachment-chip";
import { ThreadComposer } from "@/components/journey/thread-composer";
import { useThreadAttachments, type PendingAttachment } from "@/hooks/use-thread-attachments";
import { CANVAS_SCRIPT_FILE_MAX_CHARS, CANVAS_TURN_MAX_CHARS, CANVAS_TURN_MAX_IMAGES } from "@/lib/canvas-copilot/constants";
import {
  CANVAS_COMPOSER_ACCEPT, canvasFileKind, checkCanvasImage, composerContext, contextSignature, dismissalAfter, mentionSpans, NOT_DISMISSED, type ComposerContext, type Dismissal,
} from "@/lib/canvas-copilot/panel";
import { resolveMentions } from "@/lib/nodes/describe-node";
import { canvasCopilotService } from "@/services/canvas-copilot.service";
import { ComposerContextChips } from "./composer-context-chips";
import { MentionPicker } from "./mention-picker";
import type { CanvasTurnInput } from "./use-canvas-copilot-turn";
import { useNodeMention } from "./use-node-mention";

type ScriptFile = { name: string; text: string };

/** The canvas copilot's message box (spec §6.2, §5.4): the shared thread composer, with what the
 *  message is about (the open node, else the selection) and the @-mention picker inside it. Pictures
 *  upload under the canvas the moment they are attached (D605); a .md/.txt script is read here and
 *  sent as text, one at a time. */
export function CanvasCopilotComposer({ canvasId, sessionId, busy, resetKey = 0, onSend }: {
  canvasId: string;
  sessionId: string;
  busy: boolean;
  /** Changes when the chat is cleared: a chip taken off comes back. */
  resetKey?: number;
  /** `onError` hears a turn that failed; `partway` when the canvas had already been sent changes. */
  onSend: (input: CanvasTurnInput, onError: (partway: boolean) => void) => void;
}) {
  const storeApi = useCanvasStoreApi();
  const [text, setText] = useState("");
  const [script, setScript] = useState<ScriptFile | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const mention = useNodeMention({ text, setText, textarea });

  // One string per change of what the box shows, so dragging a node does not re-render it.
  const contextJson = useCanvasStore((s) => JSON.stringify(composerContext(s)));
  const context = useMemo(() => JSON.parse(contextJson) as ComposerContext, [contextJson]);
  // The × takes the chip off while the same nodes stay in front of the person: it goes once a message
  // is sent, the panel closes, the selection changes, or the chat is cleared (`resetKey`). State is
  // adjusted during render, React's way to reset state when an input changes, so no frame shows the
  // old answer.
  const signature = `${resetKey}#${contextSignature(context)}`;
  const [stored, setDismissal] = useState<Dismissal>(NOT_DISMISSED);
  const dismissal = dismissalAfter(stored, signature);
  if (dismissal !== stored) setDismissal(dismissal);
  const withContext = context.nodes.length > 0 && !dismissal.off;

  const images = useThreadAttachments({
    check: checkCanvasImage,
    upload: useCallback((file: File) => canvasCopilotService.uploadImage(canvasId, sessionId, file), [canvasId, sessionId]),
    discard: canvasCopilotService.discardImage,
  });

  const readScript = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const body = String(reader.result ?? "");
      if (body.length > CANVAS_SCRIPT_FILE_MAX_CHARS) {
        toast.error(`Keep a script file under ${CANVAS_SCRIPT_FILE_MAX_CHARS.toLocaleString("en")} characters.`);
        return;
      }
      setScript({ name: file.name, text: body });
    };
    reader.onerror = () => toast.error(`Couldn't read ${file.name}.`);
    reader.readAsText(file);
  };
  // Picked, dropped or pasted: a script is read here, anything else goes to the picture uploads
  // (which refuse what a File node does not take, on its chip).
  const add = (files: File[]) => {
    const pictures = files.filter((f) => canvasFileKind(f.name) !== "script");
    const scripts = files.filter((f) => canvasFileKind(f.name) === "script");
    if (scripts.length > 0) readScript(scripts[scripts.length - 1]);
    const room = Math.max(0, CANVAS_TURN_MAX_IMAGES - images.items.length);
    if (pictures.length > room) toast.error(`Attach at most ${CANVAS_TURN_MAX_IMAGES} pictures to one message.`);
    if (pictures.length > 0 && room > 0) images.add(pictures.slice(0, room));
  };

  const sendFromBox = () => {
    const draft: { text: string; chips: PendingAttachment[]; script: ScriptFile | null } = { text, chips: images.items, script };
    const nodes = storeApi.getState().nodes;
    onSend(
      {
        text: text.trim(),
        images: images.ready,
        scriptFile: script,
        openNodeId: withContext ? context.openNodeId : null,
        selectedIds: withContext && !context.openNodeId ? context.nodes.map((n) => n.id) : [],
        mentionedIds: resolveMentions(text, nodes),
        pointed: withContext && context.nodes.length > 0 ? { kind: "pointed", open: context.openNodeId !== null, nodes: context.nodes } : null,
      },
      (partway) => {
        // Nothing the person wrote is lost, unless the turn got far enough to change the canvas:
        // sending it again would do it twice.
        if (partway) return;
        setText((now) => now || draft.text);
        images.restore(draft.chips);
        setScript((now) => now ?? draft.script);
      },
    );
    setText("");
    images.clear();
    setScript(null);
    setDismissal({ seen: signature, off: false });
    mention.close();
  };

  const hasContext = mention.open || withContext || script !== null;
  return (
    <ThreadComposer
      busy={busy}
      placeholder="Ask the copilot… (type @ to reference a node)"
      accept={CANVAS_COMPOSER_ACCEPT}
      maxChars={CANVAS_TURN_MAX_CHARS}
      text={text}
      onTextChange={mention.onTextChange}
      attachments={{ ...images, add }}
      extraReady={script !== null}
      textareaRef={textarea}
      onKeyDown={mention.onKeyDown}
      // Read when the text changes, which is what re-renders the box: no subscription to the canvas.
      badges={mentionSpans(text, storeApi.getState().nodes)}
      onSend={sendFromBox}
      context={hasContext ? (
        <>
          <MentionPicker mention={mention} />
          {withContext && <ComposerContextChips context={context} onDismiss={() => setDismissal({ seen: signature, off: true })} />}
          {script && <ThreadAttachmentChip name={script.name} url={null} onRemove={() => setScript(null)} />}
        </>
      ) : undefined}
    />
  );
}
