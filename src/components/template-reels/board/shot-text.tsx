"use client";

import { EditableField } from "@/components/nodes/editable-field";
import { cn } from "@/lib/utils";

/** One of a shot's words on its board: its name, then the text, which is edited in place and
 *  saved when the field is left. Words that came from the concept read quieter. */
export function ShotText({ name, value, onCommit, fromConcept = false, short = false, readOnly = false, changed = false, changedLabel = "Changed by your note", shimmer = false }: {
  name: string;
  value: string;
  onCommit: (value: string) => void;
  fromConcept?: boolean;
  /** A few words on one line (the seconds, who says the line). */
  short?: boolean;
  readOnly?: boolean;
  /** The last note rewrote this word: it is marked until the next redraw. */
  changed?: boolean;
  /** What marks it when `changed`. */
  changedLabel?: string;
  /** Its words are being rewritten right now. */
  shimmer?: boolean;
}) {
  return (
    <div data-changed={changed || undefined} className={cn("grid grid-cols-[7.5rem_minmax(0,1fr)] items-baseline gap-2 rounded-md", changed && "bg-primary/5", shimmer && "animate-shimmer")}>
      <span className="py-1 text-xs font-semibold text-muted-foreground">
        {name}
        {changed && <span className="block font-medium text-primary">{changedLabel}</span>}
      </span>
      <EditableField
        value={value}
        ariaLabel={name}
        multiline={!short}
        readOnly={readOnly}
        placeholder="Add…"
        onCommit={(next) => onCommit(next.trim())}
        className={cn("text-sm", fromConcept && "text-muted-foreground")}
      />
    </div>
  );
}
