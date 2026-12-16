"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { fieldsSummary } from "@/lib/admin/templates-page";
import { moveItem } from "@/lib/templates/fields";
import { LIMITS, type CategoryForm, type FieldKind, type ScaffoldField } from "@/lib/templates/schema";
import { AddChip } from "@/components/admin/models/add-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type Fields = CategoryForm["fields"];

/** Set up 2: what a category asks about every product. Each row is a name, a hint for the app and
 *  whether the answer is fixed or a variable; rows can be moved and removed. */
export function ScaffoldFieldsEditor({ fields, onChange }: { fields: Fields; onChange: (next: Fields) => void }) {
  const set = (i: number, patch: Partial<Fields[number]>) => onChange(fields.map((f, at) => (at === i ? { ...f, ...patch } : f)));
  const counted = fields.map((f): ScaffoldField => ({ key: f.key ?? "", name: f.name, hint: f.hint, kind: f.kind }));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">{fieldsSummary(counted)}</span>
        <p className="text-sm text-muted-foreground">
          Fixed = the same in every reel of the product. Variable = it can change from reel to reel, so it gives you different ideas.
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {fields.map((field, i) => {
          const called = field.name.trim() || "this field";
          return (
            <li key={field.key ?? `new-${i}`} className="grid items-center gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto_auto]">
              <Input value={field.name} maxLength={LIMITS.fieldName} placeholder="Name" aria-label="Field name" onChange={(e) => set(i, { name: e.target.value })} />
              <Input value={field.hint} maxLength={LIMITS.fieldHint} placeholder="Hint for the app" aria-label={`Hint for ${called}`} onChange={(e) => set(i, { hint: e.target.value })} />
              <ToggleGroup
                variant="outline"
                size="sm"
                spacing={0}
                aria-label={`Kind of ${called}`}
                value={[field.kind]}
                onValueChange={(next) => { if (next[0]) set(i, { kind: next[0] as FieldKind }); }}
              >
                <ToggleGroupItem value="fixed">Fixed</ToggleGroupItem>
                <ToggleGroupItem value="variable">Variable</ToggleGroupItem>
              </ToggleGroup>
              <span className="flex items-center">
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${called} up`} disabled={i === 0} onClick={() => onChange(moveItem(fields, i, i - 1))}>
                  <ArrowUp strokeWidth={1.5} />
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${called} down`} disabled={i === fields.length - 1} onClick={() => onChange(moveItem(fields, i, i + 1))}>
                  <ArrowDown strokeWidth={1.5} />
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${called}`} disabled={fields.length === 1} onClick={() => onChange(fields.filter((_, at) => at !== i))}>
                  <Trash2 strokeWidth={1.5} />
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
      <AddChip label="Add a field" disabled={fields.length >= LIMITS.fields} onClick={() => onChange([...fields, { name: "", hint: "", kind: "fixed" }])} />
    </div>
  );
}
