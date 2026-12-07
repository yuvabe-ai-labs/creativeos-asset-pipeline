import { MessageSquareText } from "lucide-react";

/**
 * D615 — what the plan writer could not decide or had to give up (a shot too short for its moves,
 * a product it could not tell from the references, a beat cut to fit a length limit). Shown above
 * the beats so the operator sees it before generating the video; nothing renders when there are none.
 */
export function MultishotWriterNotes({ notes }: { notes: readonly string[] | undefined }) {
  if (!notes || notes.length === 0) return null;
  return (
    <div className="shrink-0 rounded-xl border border-border bg-muted/40 p-3">
      <div className="flex items-center gap-1.5">
        <MessageSquareText className="size-3.5 text-muted-foreground" strokeWidth={1.5} />
        <span className="text-xs font-medium text-foreground">Notes from the writer</span>
      </div>
      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
        {notes.map((note, i) => (
          <li key={i}>{note}</li>
        ))}
      </ul>
    </div>
  );
}
