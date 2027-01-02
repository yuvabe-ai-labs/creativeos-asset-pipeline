import { X } from "lucide-react";
import { CELL_LABELS } from "@/lib/admin/templates-page";
import { BEAT_LABELS, FILMED_CELLS, KEPT_CELLS, LIMITS, type BeatLabel, type ConceptBeat, type ShotCell } from "@/lib/templates/schema";
import { EditableField } from "@/components/nodes/editable-field";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

const ROWS: { title: string; cells: readonly ShotCell[]; placeholder: string; className: string; titleClass: string }[] = [
  { title: "Kept in every reel", cells: KEPT_CELLS, placeholder: "Needed", className: "border-t pt-2.5", titleClass: "text-foreground" },
  { title: "Filmed again for each product", cells: FILMED_CELLS, placeholder: "Optional", className: "", titleClass: "text-primary" },
];

/** One shot of a concept: when it runs, its label and job, what happens in it (every reel does the
 *  same with its own product), the three cells kept in every reel and the three filmed again for
 *  each product, and what the sample showed (replaced in every reel). */
export function ConceptShotCard({ beat, index, time, onChange, onRemove }: {
  beat: ConceptBeat;
  index: number;
  time: string;
  onChange: (patch: Partial<ConceptBeat>) => void;
  onRemove: () => void;
}) {
  const n = index + 1;
  return (
    <li className="flex flex-col gap-2.5 rounded-[10px] border p-3.5">
      <div className="grid grid-cols-[84px_120px_minmax(0,1fr)_auto] items-center gap-3">
        <span className="text-[0.8125rem] tabular-nums text-muted-foreground">{time}</span>
        <Select value={beat.label} onValueChange={(v) => v && onChange({ label: v as BeatLabel })}>
          <SelectTrigger className="w-full font-semibold" aria-label={`Label of shot ${n}`}><SelectValue>{beat.label}</SelectValue></SelectTrigger>
          <SelectContent>{BEAT_LABELS.map((label) => <SelectItem key={label} value={label}>{label}</SelectItem>)}</SelectContent>
        </Select>
        <div className="flex min-w-0 items-baseline gap-1 text-sm">
          <span className="shrink-0 text-muted-foreground">Its job:</span>
          <EditableField ariaLabel={`Job of shot ${n}`} value={beat.job} placeholder="Needed" onCommit={(job) => onChange({ job: job.slice(0, LIMITS.job) })} />
        </div>
        <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Remove shot ${n}`} onClick={onRemove}>
          <X strokeWidth={1.5} />
        </Button>
      </div>
      <div className="grid items-start gap-3 border-t pt-2.5 md:grid-cols-[150px_minmax(0,1fr)]">
        <span className="pt-0.5 text-xs font-semibold text-foreground">What happens</span>
        <div className="min-w-0 text-sm">
          <EditableField multiline className="-mx-1.5" ariaLabel={`What happens in shot ${n}`} value={beat.happens} placeholder="Optional" onCommit={(happens) => onChange({ happens: happens.slice(0, LIMITS.happens) })} />
        </div>
      </div>
      {ROWS.map((row) => (
        <div key={row.title} className={cn("grid items-start gap-3 md:grid-cols-[150px_repeat(3,minmax(0,1fr))]", row.className)}>
          <span className={cn("pt-0.5 text-xs font-semibold", row.titleClass)}>{row.title}</span>
          {row.cells.map((cell) => (
            <div key={cell} className="flex min-w-0 flex-col gap-0.5 text-sm">
              <span className="text-xs font-semibold text-muted-foreground">{CELL_LABELS[cell]}</span>
              <EditableField multiline className="-mx-1.5" ariaLabel={`${CELL_LABELS[cell]} of shot ${n}`} value={beat[cell]} placeholder={row.placeholder} onCommit={(v) => onChange({ [cell]: v.slice(0, LIMITS.cell) })} />
            </div>
          ))}
        </div>
      ))}
      <div className="flex flex-wrap items-baseline gap-x-1 rounded-lg bg-muted/60 px-2.5 py-1.5 text-[0.8125rem] text-muted-foreground">
        <span className="shrink-0 font-semibold">In the sample (replaced in every reel):</span>
        <span className="min-w-0 flex-1 basis-60">
          <EditableField multiline ariaLabel={`Sample of shot ${n}`} value={beat.sample} placeholder="Optional" onCommit={(sample) => onChange({ sample: sample.slice(0, LIMITS.cell) })} />
        </span>
      </div>
    </li>
  );
}
