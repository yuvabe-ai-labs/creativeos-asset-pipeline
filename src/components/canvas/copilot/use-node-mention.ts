"use client";

import { useState, type KeyboardEvent, type RefObject } from "react";
import { useCanvasStoreApi } from "@/components/canvas/canvas-store-provider";
import { nodeLabel } from "@/lib/nodes/describe-node";

export type MentionOption = { id: string; handle: string; name: string };

/** How many nodes the picker lists, so it stays scannable. */
const MAX_OPTIONS = 8;

/** The @-mention picker's state, ported from the old canvas composer (copilot-composer.tsx). Typing
 *  "@word" lists the canvas's nodes matching it by handle or name; choosing one writes its handle and
 *  name into the message ("@FILE-469A Product image "). The handle is what the turn resolves
 *  (resolveMentions stops at the space); the name is for the person reading the thread. */
export function useNodeMention({ text, setText, textarea }: {
  text: string;
  setText: (text: string) => void;
  textarea: RefObject<HTMLTextAreaElement | null>;
}) {
  const storeApi = useCanvasStoreApi();
  // Non-null while the message is mid-@reference.
  const [mention, setMention] = useState<{ query: string; start: number } | null>(null);
  const [index, setIndex] = useState(0);

  // Read when the picker draws, which is on each keystroke: no subscription to the canvas.
  const options: MentionOption[] =
    mention === null
      ? []
      : storeApi
          .getState()
          .nodes.map((n) => ({ id: n.id, ...nodeLabel(n) }))
          .filter((o) => {
            const q = mention.query.toLowerCase();
            return o.handle.toLowerCase().includes(q) || o.name.toLowerCase().includes(q);
          })
          .slice(0, MAX_OPTIONS);

  /** On each keystroke, an "@word" right before the caret opens or refreshes the picker. */
  const onTextChange = (value: string) => {
    setText(value);
    const caret = textarea.current?.selectionStart ?? value.length;
    const m = value.slice(0, caret).match(/@([\w-]*)$/);
    if (m) {
      setMention({ query: m[1], start: caret - m[0].length });
      setIndex(0);
    } else {
      setMention(null);
    }
  };

  /** Replaces the "@query" at the caret with the node's handle and name. */
  const insert = (o: MentionOption) => {
    if (mention === null) return;
    const el = textarea.current;
    const caret = el?.selectionStart ?? text.length;
    const before = text.slice(0, mention.start);
    const inserted = `@${o.handle} ${o.name} `;
    setText(before + inserted + text.slice(caret));
    setMention(null);
    const pos = (before + inserted).length;
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(pos, pos);
    });
  };

  /** While the picker is open, the arrows, Enter and Escape drive it, not the message box. */
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (mention === null || options.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setIndex((i) => (i + 1) % options.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIndex((i) => (i - 1 + options.length) % options.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const option = options[index];
      if (option) insert(option);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setMention(null);
    }
  };

  return { open: mention !== null && options.length > 0, options, index, setIndex, insert, onTextChange, onKeyDown, close: () => setMention(null) };
}

export type NodeMention = ReturnType<typeof useNodeMention>;
