"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ReelShot } from "@/lib/reels/schema";
import { ShotSketch } from "./shot-sketch";

/** The frame a shot not added yet is shown in: no sketch, nothing drawn. */
const NEW_SKETCH: Pick<ReelShot, "sketch"> = { sketch: { status: "none", url: null, error: null } };
/** The words of a shot being written, as lines of about the length they will have. */
const WORD_LINES = ["w-10", "w-3/4", "w-2/3", "w-3/5", "w-1/2", "w-2/5"];

/** Adds a shot at a place in the list. Closed it is a dashed chip; pressed, it opens a shot's own
 *  row in its place: the same frame, note box and button as a redraw, asking what the shot is for.
 *  While the shot is written the frame and its words are skeletons, as a shot being drawn is. The
 *  row closes once the shot is in, and keeps the note when it is refused. */
export function AddShot({ at, perSketch, mayGenerate, disabled, adding, across = false, onAdd }: {
  /** Where the shot goes: 0 is before the first. */
  at: number;
  perSketch: number | null;
  mayGenerate: boolean;
  disabled: boolean;
  adding: boolean;
  /** In the row of sketches: only the frame with its box and button, no words beside it. */
  across?: boolean;
  /** `done` closes the row; call it once the shot is added. */
  onAdd: (at: number, note: string, done: () => void) => void;
}) {
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <Button variant="ghost" size="xs" disabled={disabled} onClick={() => setOpen(true)} className="border border-dashed border-primary/40 text-primary hover:bg-primary/5 hover:text-primary">
        <Plus strokeWidth={1.5} />
        Add a shot
      </Button>
    );
  }

  const sketch = (
    <ShotSketch
      adds takesNote shot={NEW_SKETCH} number={at + 1} busy={disabled} perSketch={perSketch} mayGenerate={mayGenerate} changing={adding}
      onRedraw={(note) => onAdd(at, note, () => setOpen(false))}
    />
  );
  const cancel = (
    <Button variant="ghost" size="icon-xs" aria-label="Cancel the new shot" disabled={adding} onClick={() => setOpen(false)}>
      <X strokeWidth={1.5} />
    </Button>
  );

  if (across) return <div className="flex flex-col items-center gap-2">{sketch}{cancel}</div>;
  return (
    <div className="grid w-full gap-5 py-2 sm:grid-cols-[150px_minmax(0,1fr)]">
      {sketch}
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex items-start justify-between gap-2 pb-1">
          <p className="text-xs font-semibold tracking-[0.08em] text-muted-foreground">New shot</p>
          {cancel}
        </div>
        {adding ? (
          <div className="flex flex-col gap-3" aria-live="polite" aria-label="Writing the shot">
            {WORD_LINES.map((width, i) => <Skeleton key={i} className={`h-4 ${width}`} />)}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Say what this shot is for. Its words are written in the reel&apos;s style, and it is drawn like the others.</p>
        )}
      </div>
    </div>
  );
}
