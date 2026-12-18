import { Trash2 } from "lucide-react";
import { CELL_LABELS } from "@/lib/admin/templates-page";
import { BEAT_LABELS, FILMED_CELLS, KEPT_CELLS, LIMITS, type BeatLabel, type ConceptBeat, type ShotCell } from "@/lib/templates/schema";
import { EditableField } from "@/components/nodes/editable-field";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const ROWS: { title: string; cells: readonly ShotCell[]; placeholder: string }[] = [
  { title: "Kept in every reel", cells: KEPT_CELLS, placeholder: "Needed" },
  { title: "Filmed again for each product", cells: FILMED_CELLS, placeholder: "Optional" },
];

/** One shot of a concept: when it runs, its label and job, the three cells kept in every reel and
 *  the three filmed again for each product, and what the sample showed (replaced in every reel). */
export function ConceptShotCard({ beat, index, time, onChange, onRemove }: {
  beat: ConceptBeat;
  index: number;
  time: string;
  onChange: (patch: Partial<ConceptBeat>) => void;
  onRemove: () => void;
}) {
  const n = index + 1;
  return (
    <li className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-3">
        {time && <span className="text-sm font-medium tabular-nums">{time}</span>}
        <Select value={beat.label} onValueChange={(v) => v && onChange({ label: v as BeatLabel })}>
          <SelectTrigger className="w-32" aria-label={`Label of shot ${n}`}><SelectValue>{beat.label}</SelectValue></SelectTrigger>
          <SelectContent>{BEAT_LABELS.map((label) => <SelectItem key={label} value={label}>{label}</SelectItem>)}</SelectContent>
        </Select>
        <div className="flex min-w-0 flex-1 items-center gap-2 text-sm">
          <span className="shrink-0 font-medium text-muted-foreground">Its job</span>
          <EditableField ariaLabel={`Job of shot ${n}`} value={beat.job} placeholder="Needed" onCommit={(job) => onChange({ job: job.slice(0, LIMITS.job) })} />
        </div>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove shot ${n}`} onClick={onRemove}>
          <Trash2 strokeWidth={1.5} />
        </Button>
      </div>
      {ROWS.map((row) => (
        <div key={row.title} className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{row.title}</span>
          <div className="grid gap-3 text-sm md:grid-cols-3">
            {row.cells.map((cell) => (
              <div key={cell} className="flex min-w-0 flex-col gap-0.5">
                <span className="px-1.5 text-xs text-muted-foreground">{CELL_LABELS[cell]}</span>
                <EditableField multiline ariaLabel={`${CELL_LABELS[cell]} of shot ${n}`} value={beat[cell]} placeholder={row.placeholder} onCommit={(v) => onChange({ [cell]: v.slice(0, LIMITS.cell) })} />
              </div>
            ))}
          </div>
        </div>
      ))}
      <div className="flex flex-col gap-0.5 text-sm text-muted-foreground">
        <span className="px-1.5 text-xs">In the sample (replaced in every reel)</span>
        <EditableField multiline ariaLabel={`Sample of shot ${n}`} value={beat.sample} placeholder="Optional" onCommit={(sample) => onChange({ sample: sample.slice(0, LIMITS.cell) })} />
      </div>
    </li>
  );
}
