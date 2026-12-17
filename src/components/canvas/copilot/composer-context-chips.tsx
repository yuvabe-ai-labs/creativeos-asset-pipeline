"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ComposerContext } from "@/lib/canvas-copilot/panel";
import { ContextNodeChips } from "./context-node-chips";

/** What the next message is about, inside the message box (spec §6.2): the open node ("Shot 3"), or
 *  else the selected nodes, as the old composer's selection chips. The × leaves them off this one
 *  message. */
export function ComposerContextChips({ context, onDismiss }: { context: ComposerContext; onDismiss: () => void }) {
  const { nodes, openNodeId } = context;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <ContextNodeChips nodes={nodes} label={openNodeId ? "The open node" : "The selected nodes"} />
      <Button
        variant="ghost"
        size="icon-xs"
        type="button"
        onClick={onDismiss}
        aria-label={openNodeId ? "Don't include the open node in this message" : "Don't include the selection in this message"}
        className="size-5 text-primary/60 hover:bg-transparent hover:text-primary"
      >
        <X className="size-3" strokeWidth={1.5} />
      </Button>
    </div>
  );
}
