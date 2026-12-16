"use client";

import { variableFields } from "@/lib/templates/fields";
import { LIMITS, type ConceptVariable, type ScaffoldField } from "@/lib/templates/schema";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** The category's variables, each ticked when this concept uses it, with the value its video shows. */
export function ConceptVariablesEditor({ fields, variables, onChange }: {
  fields: ScaffoldField[];
  variables: ConceptVariable[];
  onChange: (next: ConceptVariable[]) => void;
}) {
  const all = variableFields(fields);
  const used = new Map(variables.map((v) => [v.key, v]));
  // Kept in the category's order, so the list reads the same on every concept.
  const set = (key: string, value: ConceptVariable | null) =>
    onChange(all.flatMap((f) => (f.key === key ? (value ? [value] : []) : used.has(f.key) ? [used.get(f.key)!] : [])));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">{variables.length} of {all.length} used</span>
        <p className="text-sm text-muted-foreground">
          Each ticked variable changes from idea to idea, using each product&apos;s own values. The value from this video is only the example.
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {all.map((field) => {
          const mine = used.get(field.key);
          return (
            <li key={field.key} className="grid items-center gap-2 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
              <Label className="flex items-center gap-2 text-sm font-medium">
                <Checkbox aria-label={`Use ${field.name}`} checked={Boolean(mine)} onCheckedChange={(on) => set(field.key, on === true ? { key: field.key, example: "" } : null)} />
                <span className={mine ? "text-foreground" : "text-muted-foreground"}>{field.name}</span>
              </Label>
              {mine ? (
                <Input value={mine.example} maxLength={LIMITS.example} placeholder="In this video" aria-label={`${field.name} in this video`} onChange={(e) => set(field.key, { key: field.key, example: e.target.value })} />
              ) : (
                <span className="text-sm text-muted-foreground">Not used: it stays out of this concept&apos;s ideas</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
