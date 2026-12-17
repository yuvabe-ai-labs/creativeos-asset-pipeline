"use client";

import { Check, Trash2 } from "lucide-react";
import { BEAT_LABELS, LIMITS, type BeatLabel, type ConceptBeat, type ScaffoldField } from "@/lib/templates/schema";
import { AddChip } from "@/components/admin/models/add-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";

/** One grid for the header and every row, so the three column names sit over their fields. */
const COLUMNS = "gap-2 md:grid-cols-[5.5rem_8rem_minmax(0,1fr)_2rem]";
/** A variable chip: a dashed outline while off, a tinted chip with a tick once the beat draws on it. */
const CHIP = "border-dashed text-muted-foreground aria-pressed:border-solid aria-pressed:border-primary/40 aria-pressed:bg-primary/5 aria-pressed:text-primary";

/** A concept's beats in order: where each starts in the video, its label (from the fixed list),
 *  its kind of shot, and which of the concept's variables it draws on. */
export function ConceptBeatsEditor({ beats, used, fields, onChange }: {
  beats: ConceptBeat[];
  used: string[];
  fields: ScaffoldField[];
  onChange: (next: ConceptBeat[]) => void;
}) {
  const set = (i: number, patch: Partial<ConceptBeat>) => onChange(beats.map((b, at) => (at === i ? { ...b, ...patch } : b)));
  const usedFields = used.flatMap((key) => fields.filter((f) => f.key === key));

  return (
    <div className="flex flex-col gap-3">
      {beats.length > 0 && (
        <div className={`hidden text-sm font-medium text-muted-foreground md:grid ${COLUMNS}`} aria-hidden>
          <span>Starts at</span>
          <span>Beat</span>
          <span>Kind of shot</span>
        </div>
      )}
      <ul className="flex flex-col gap-3">
        {beats.map((beat, i) => (
          <li key={i} className={`grid items-start border-b pb-3 last:border-b-0 last:pb-0 ${COLUMNS}`}>
            <InputGroup>
              <InputGroupInput
                type="number" min={0} max={LIMITS.maxSeconds} step={0.1} placeholder="0.0"
                aria-label={`Second beat ${i + 1} starts in the video`}
                value={beat.at ?? ""}
                onChange={(e) => set(i, { at: e.target.value === "" ? null : Math.round(Number(e.target.value) * 10) / 10 })}
              />
              <InputGroupAddon align="inline-end">s</InputGroupAddon>
            </InputGroup>
            <Select value={beat.label} onValueChange={(v) => v && set(i, { label: v as BeatLabel })}>
              <SelectTrigger className="w-full" aria-label={`Label of beat ${i + 1}`}>
                <SelectValue>{beat.label}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {BEAT_LABELS.map((label) => <SelectItem key={label} value={label}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
            <div className="flex min-w-0 flex-col gap-2">
              <Input value={beat.shot} maxLength={LIMITS.shot} placeholder="Kind of shot" aria-label={`Kind of shot of beat ${i + 1}`} onChange={(e) => set(i, { shot: e.target.value })} />
              <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
                <span>{usedFields.length === 0 ? "Same in every reel" : beat.variables.length === 0 ? "Same in every reel. Draws on" : "Draws on"}</span>
                {usedFields.map((f) => {
                  const on = beat.variables.includes(f.key);
                  return (
                    <Toggle
                      key={f.key} variant="outline" size="sm" className={CHIP}
                      aria-label={`${beat.label} draws on ${f.name}`}
                      pressed={on}
                      onPressedChange={(next) => set(i, { variables: next ? [...beat.variables, f.key] : beat.variables.filter((k) => k !== f.key) })}
                    >
                      {on && <Check strokeWidth={1.5} />}
                      {f.name}
                    </Toggle>
                  );
                })}
              </div>
            </div>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove beat ${i + 1}`} onClick={() => onChange(beats.filter((_, at) => at !== i))}>
              <Trash2 strokeWidth={1.5} />
            </Button>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">A beat&apos;s label is picked from a list: {BEAT_LABELS.join(", ")}. A label can repeat.</p>
      <AddChip label="Add a beat" disabled={beats.length >= LIMITS.beats} onClick={() => onChange([...beats, { label: "BODY", shot: "", at: null, variables: [] }])} />
    </div>
  );
}
