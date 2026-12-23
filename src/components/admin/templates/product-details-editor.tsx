"use client";

import { detailsSummary } from "@/lib/admin/templates-page";
import { LIMITS, type CategoryForm } from "@/lib/templates/schema";
import { AddChip } from "@/components/admin/models/add-chip";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { ListRowActions } from "./list-row-actions";

type Fields = CategoryForm["fields"];

const ROW = "grid items-center gap-3 md:grid-cols-[12.5rem_minmax(0,1fr)_13.75rem_13.75rem_2.5rem]";

/** Set up 2: what a category asks about every product. Each row is a name, a hint for the app, a
 *  tick for whether it changes between ideas and a tick for whether the app may suggest an answer
 *  when it finds none (D683); a row can be removed unless it changes between ideas. */
export function ProductDetailsEditor({ fields, onChange }: { fields: Fields; onChange: (next: Fields) => void }) {
  const set = (i: number, patch: Partial<Fields[number]>) => onChange(fields.map((f, at) => (at === i ? { ...f, ...patch } : f)));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl font-semibold">Product details</h2>
        <span className="text-[0.8125rem] text-muted-foreground">{detailsSummary(fields.map((f) => ({ key: f.key ?? "", name: f.name, hint: f.hint, changes: f.changes })))}</span>
      </div>
      <p className="text-sm text-muted-foreground">
        What the app fills in for every product in this category. Most details are the same in every idea. Tick the ones that should change between ideas: each idea takes one answer from each of them, and that is its angle. Tick Suggest when not found only for details that set a scene, such as who uses it or when: the app never suggests a fact.
      </p>
      <div className={`${ROW} hidden py-1 text-xs font-semibold text-muted-foreground md:grid`}>
        <span>Detail</span>
        <span>Hint for the app</span>
        <span>In ideas</span>
        <span>When not found</span>
        <span />
      </div>
      <ul className="flex flex-col">
        {fields.map((field, i) => {
          const called = field.name.trim() || "this detail";
          const stuck = `Untick ${called} before removing it. Ideas are told apart by it.`;
          return (
            <li key={field.key ?? `new-${i}`} className={`${ROW} border-t border-border/60 py-1.5`}>
              <Input value={field.name} maxLength={LIMITS.fieldName} placeholder="Name" aria-label="Detail name" onChange={(e) => set(i, { name: e.target.value })} />
              <Input value={field.hint} maxLength={LIMITS.fieldHint} placeholder="Hint for the app" aria-label={`Hint for ${called}`} onChange={(e) => set(i, { hint: e.target.value })} />
              <Label className={cn("flex items-center gap-2 text-[0.8125rem] font-semibold", field.changes ? "text-primary" : "text-muted-foreground")}>
                <Checkbox checked={field.changes} aria-label={`${called} changes between ideas`} onCheckedChange={(on) => set(i, { changes: Boolean(on) })} />
                {field.changes ? "Changes between ideas" : "Same in every idea"}
              </Label>
              <Label className={cn("flex items-center gap-2 text-[0.8125rem] font-semibold", field.suggest ? "text-primary" : "text-muted-foreground")}>
                <Checkbox checked={field.suggest === true} aria-label={`Suggest ${called} when not found`} onCheckedChange={(on) => set(i, { suggest: Boolean(on) })} />
                {field.suggest ? "Suggest when not found" : "Only when found"}
              </Label>
              <ListRowActions
                label={field.changes ? stuck : `Remove ${called}`}
                reason={field.changes ? stuck : fields.length === 1 ? "A category needs at least one detail." : null}
                onRemove={() => onChange(fields.filter((_, at) => at !== i))}
              />
            </li>
          );
        })}
      </ul>
      <AddChip label="Add a detail" className="mt-1.5 rounded-lg px-3.5 text-sm font-semibold" disabled={fields.length >= LIMITS.fields} onClick={() => onChange([...fields, { name: "", hint: "", changes: false, suggest: false }])} />
    </div>
  );
}
