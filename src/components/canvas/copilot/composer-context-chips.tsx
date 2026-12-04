"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ComposerContext } from "@/lib/canvas-copilot/panel";

/** How many nodes are named before the rest are counted. */
const MAX_CHIPS = 3;

/** What the next message is about, inside the message box (spec §6.2): the open node ("Shot 3"), or
 *  else the selected nodes, as the old composer's selection chips. The × leaves them off this one
 *  message. */
export function ComposerContextChips({ context, onDismiss }: { context: ComposerContext; onDismiss: () => void }) {
  const { nodes, openNodeId } = context;
  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label={openNodeId ? "The open node" : "The selected nodes"}>
      {nodes.slice(0, MAX_CHIPS).map((n) => (
        <span
          key={n.id}
          className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/5 px-2.5 py-1 text-xs font-normal text-primary"
        >
          <span className="text-eyebrow text-[9px] opacity-60">{n.handle}</span>
          <span className="max-w-[160px] truncate">{n.label}</span>
        </span>
      ))}
      {nodes.length > MAX_CHIPS && (
        <span className="rounded-full border border-primary/30 bg-primary/5 px-2 py-1 text-xs font-normal text-primary">
          +{nodes.length - MAX_CHIPS}
        </span>
      )}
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
