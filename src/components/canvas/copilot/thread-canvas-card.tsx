import { Check, CircleDashed, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { STATUS_TONE } from "@/components/journey/thread-status-lines";
import { instructionLine, type CanvasCard, type CardLine, type UndoState } from "@/lib/canvas-copilot/instructions";
import { cn } from "@/lib/utils";

const TONE: Record<CardLine["state"], string> = {
  done: STATUS_TONE.done,
  failed: STATUS_TONE.failed,
  // Not a claim either way (spec §11): the canvas never said it was done.
  unconfirmed: "text-muted-foreground",
};

const ICON = { done: Check, failed: X, unconfirmed: CircleDashed } as const;

/** What the copilot did on the canvas in one turn (D574), one line per instruction, worded by code
 *  from what the editor reported, the way status lines read. A field change carries Undo while the
 *  field still holds what the copilot wrote (spec §5.2). */
export function ThreadCanvasCard({ card, busy, undo, onUndo }: {
  card: CanvasCard;
  /** Something is in flight (a turn, an undo): Undo waits. */
  busy: boolean;
  undo: (index: number) => UndoState;
  onUndo: (index: number) => void;
}) {
  return (
    <ul className="flex flex-col gap-2">
      {card.instructions.map((instruction, i) => {
        const line = instructionLine(instruction, card.results?.[i] ?? null, card.labels);
        const Icon = ICON[line.state];
        const state = undo(i);
        return (
          <li key={i} className={cn("flex items-start gap-2 text-sm font-medium", TONE[line.state])}>
            <Icon className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} aria-hidden />
            <span className="min-w-0 flex-1">{line.text}</span>
            {state === "available" && (
              <Button variant="ghost" size="xs" className="-my-1 shrink-0" disabled={busy} onClick={() => onUndo(i)}>
                Undo
              </Button>
            )}
            {state === "changed-since" && <span className="shrink-0 text-xs font-normal text-muted-foreground">Changed since; can&apos;t undo</span>}
            {state === "undone" && <span className="shrink-0 text-xs font-normal text-muted-foreground">Undone</span>}
          </li>
        );
      })}
    </ul>
  );
}
