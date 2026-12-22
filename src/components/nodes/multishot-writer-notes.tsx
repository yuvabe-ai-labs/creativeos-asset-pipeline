import { MessageSquareText } from "lucide-react";
import { PLAN_LINES_STALE_MESSAGE } from "@/lib/nodes/multishot-plan";

/**
 * D615 — what the plan writer could not decide or had to give up (a shot too short for its moves,
 * a product it could not tell from the references, a beat cut to fit a length limit). Shown above
 * the beats so the operator sees it before generating the video; nothing renders when there are none.
 * D686 — `stale`: the script's lines changed since the plan was written, said first.
 */
export function MultishotWriterNotes({ notes, stale = false }: { notes: readonly string[] | undefined; stale?: boolean }) {
  const shown = [...(stale ? [PLAN_LINES_STALE_MESSAGE] : []), ...(notes ?? [])];
  if (shown.length === 0) return null;
  return (
    <div className="shrink-0 rounded-xl border border-border bg-muted/40 p-3">
      <div className="flex items-center gap-1.5">
        <MessageSquareText className="size-3.5 text-muted-foreground" strokeWidth={1.5} />
        <span className="text-xs font-medium text-foreground">Notes from the writer</span>
      </div>
      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
        {shown.map((note, i) => (
          <li key={i} className={stale && i === 0 ? "font-medium text-foreground" : undefined}>{note}</li>
        ))}
      </ul>
    </div>
  );
}
