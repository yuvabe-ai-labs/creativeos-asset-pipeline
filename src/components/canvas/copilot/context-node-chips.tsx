import type { ContextNode } from "@/lib/canvas-copilot/panel";
import { cn } from "@/lib/utils";

/** How many nodes are named before the rest are counted. */
const MAX_CHIPS = 3;

const CHIP = "rounded-full border border-primary/30 bg-primary/5 text-xs font-normal text-primary";

/** The chips naming the node a message is about: the open node ("Shot 3"), or else the selected
 *  nodes. The same in the message box, before it is sent, and on the sent message in the thread
 *  (D647). */
export function ContextNodeChips({ nodes, label, className }: { nodes: ContextNode[]; label: string; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)} aria-label={label}>
      {nodes.slice(0, MAX_CHIPS).map((n) => (
        <span key={n.id} className={cn(CHIP, "inline-flex items-center gap-1.5 px-2.5 py-1")}>
          <span className="text-eyebrow text-[9px] opacity-60">{n.handle}</span>
          <span className="max-w-40 truncate">{n.label}</span>
        </span>
      ))}
      {nodes.length > MAX_CHIPS && <span className={cn(CHIP, "px-2 py-1")}>+{nodes.length - MAX_CHIPS}</span>}
    </div>
  );
}
