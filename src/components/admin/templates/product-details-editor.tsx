"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { detailsSummary } from "@/lib/admin/templates-page";
import { moveItem } from "@/lib/templates/fields";
import { LIMITS, type CategoryForm } from "@/lib/templates/schema";
import { AddChip } from "@/components/admin/models/add-chip";
import { DisabledReason } from "@/components/nodes/disabled-reason";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Fields = CategoryForm["fields"];

const ROW = "grid items-center gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_11rem_7.5rem]";

/** Set up 2: what a category asks about every product. Each row is a name, a hint for the app and a
 *  tick for whether it changes between ideas; rows can be moved, and removed unless ticked. */
export function ProductDetailsEditor({ fields, onChange }: { fields: Fields; onChange: (next: Fields) => void }) {
  const set = (i: number, patch: Partial<Fields[number]>) => onChange(fields.map((f, at) => (at === i ? { ...f, ...patch } : f)));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">{detailsSummary(fields.map((f) => ({ key: f.key ?? "", name: f.name, hint: f.hint, changes: f.changes })))}</span>
        <p className="text-sm text-muted-foreground">
          A ticked detail changes from one idea to the next. Together the ticked ones are an idea&apos;s angle.
        </p>
      </div>
      <div className={`${ROW} hidden text-sm font-semibold md:grid`}>
        <span>Detail</span>
        <span>Hint for the app</span>
        <span>In ideas</span>
        <span />
      </div>
      <ul className="flex flex-col gap-2">
        {fields.map((field, i) => {
          const called = field.name.trim() || "this detail";
          const stuck = `Untick ${called} before removing it. Ideas are told apart by it.`;
          return (
            <li key={field.key ?? `new-${i}`} className={ROW}>
              <Input value={field.name} maxLength={LIMITS.fieldName} placeholder="Name" aria-label="Detail name" onChange={(e) => set(i, { name: e.target.value })} />
              <Input value={field.hint} maxLength={LIMITS.fieldHint} placeholder="Hint for the app" aria-label={`Hint for ${called}`} onChange={(e) => set(i, { hint: e.target.value })} />
              <Label className="flex items-center gap-2 text-sm font-normal">
                <Checkbox checked={field.changes} aria-label={`${called} changes between ideas`} onCheckedChange={(on) => set(i, { changes: Boolean(on) })} />
                {field.changes ? "Changes between ideas" : "Same in every idea"}
              </Label>
              <span className="flex items-center">
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${called} up`} disabled={i === 0} onClick={() => onChange(moveItem(fields, i, i - 1))}>
                  <ArrowUp strokeWidth={1.5} />
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${called} down`} disabled={i === fields.length - 1} onClick={() => onChange(moveItem(fields, i, i + 1))}>
                  <ArrowDown strokeWidth={1.5} />
                </Button>
                <DisabledReason reason={field.changes ? stuck : null} className="inline-flex">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={field.changes ? stuck : `Remove ${called}`}
                    disabled={field.changes || fields.length === 1}
                    onClick={() => onChange(fields.filter((_, at) => at !== i))}
                  >
                    <Trash2 strokeWidth={1.5} />
                  </Button>
                </DisabledReason>
              </span>
            </li>
          );
        })}
      </ul>
      <AddChip label="Add a detail" disabled={fields.length >= LIMITS.fields} onClick={() => onChange([...fields, { name: "", hint: "", changes: false }])} />
    </div>
  );
}
