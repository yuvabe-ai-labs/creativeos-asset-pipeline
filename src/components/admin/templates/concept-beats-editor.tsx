"use client";

import { Trash2 } from "lucide-react";
import { BEAT_LABELS, LIMITS, type BeatLabel, type ConceptBeat, type ScaffoldField } from "@/lib/templates/schema";
import { AddChip } from "@/components/admin/models/add-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";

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
      <ul className="flex flex-col gap-3">
        {beats.map((beat, i) => (
          <li key={i} className="grid items-start gap-2 border-b pb-3 last:border-b-0 last:pb-0 md:grid-cols-[5.5rem_8rem_minmax(0,1fr)_auto]">
            <Input
              type="number" min={0} max={LIMITS.maxSeconds} step={0.1} placeholder="Second"
              aria-label={`Second beat ${i + 1} starts in the video`}
              value={beat.at ?? ""}
              onChange={(e) => set(i, { at: e.target.value === "" ? null : Math.round(Number(e.target.value) * 10) / 10 })}
            />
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
                <span>Draws on</span>
                {usedFields.map((f) => (
                  <Toggle
                    key={f.key} variant="outline" size="sm"
                    aria-label={`${beat.label} draws on ${f.name}`}
                    pressed={beat.variables.includes(f.key)}
                    onPressedChange={(on) => set(i, { variables: on ? [...beat.variables, f.key] : beat.variables.filter((k) => k !== f.key) })}
                  >
                    {f.name}
                  </Toggle>
                ))}
                {beat.variables.length === 0 && <span>nothing. Same in every reel</span>}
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
