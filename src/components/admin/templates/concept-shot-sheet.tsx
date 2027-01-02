import { BEAT_LABELS, LIMITS, type ConceptBeat } from "@/lib/templates/schema";
import { emptyBeat } from "@/lib/templates/fields";
import { shotTime } from "@/lib/templates/draft/view";
import { AddChip } from "@/components/admin/models/add-chip";
import { ConceptShotCard } from "./concept-shot-card";

/** A concept's shots in order, one card each. Every reel does what a card's "What happens" says with
 *  its own product, keeps the first row as written and films the second row again. */
export function ConceptShotSheet({ beats, lengthSeconds, onChange }: {
  beats: ConceptBeat[];
  lengthSeconds: number;
  onChange: (next: ConceptBeat[]) => void;
}) {
  const set = (i: number, patch: Partial<ConceptBeat>) => onChange(beats.map((b, at) => (at === i ? { ...b, ...patch } : b)));
  return (
    <div className="flex flex-col gap-3">
      <p className="max-w-[720px] text-[0.8125rem] text-muted-foreground">
        Everything the app read from each shot. Every reel made from this concept does what “What happens” says with its own product, keeps the first row as written, and films the second row again. Click any text to change it.
      </p>
      <ul className="flex flex-col gap-3">
        {beats.map((beat, i) => (
          <ConceptShotCard
            key={i} beat={beat} index={i} time={shotTime(beats, i, lengthSeconds)}
            onChange={(patch) => set(i, patch)} onRemove={() => onChange(beats.filter((_, at) => at !== i))}
          />
        ))}
      </ul>
      <p className="text-[0.8125rem] text-muted-foreground">A beat&apos;s label is picked from a list: {BEAT_LABELS.join(", ")}. A label can repeat.</p>
      <AddChip label="Add a beat" disabled={beats.length >= LIMITS.beats} onClick={() => onChange([...beats, emptyBeat()])} />
    </div>
  );
}
