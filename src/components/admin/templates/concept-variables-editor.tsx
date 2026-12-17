"use client";

import { useRef } from "react";
import { variableFields } from "@/lib/templates/fields";
import type { ConceptVariable, ScaffoldField } from "@/lib/templates/schema";
import { Checkbox } from "@/components/ui/checkbox";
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
  // The video's value of a variable that was unticked, kept while the page is open in case it is ticked again.
  const shown = useRef(new Map<string, string>());
  const tick = (key: string, on: boolean) => {
    const was = used.get(key)?.example;
    if (!on && was) shown.current.set(key, was);
    set(key, on ? { key, example: shown.current.get(key) ?? "" } : null);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">{variables.length} of {all.length} used</span>
        <p className="text-sm text-muted-foreground">
          Each ticked variable changes from idea to idea, using each product&apos;s own values. One you leave unticked stays out of this concept&apos;s ideas.
        </p>
      </div>
      <ul className="flex flex-col gap-3">
        {all.map((field) => {
          const mine = used.get(field.key);
          return (
            <li key={field.key} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <Label className="flex items-center gap-2 text-sm font-medium">
                {/* Ticking again keeps the value the video showed, so a slip loses nothing. */}
                <Checkbox aria-label={`Use ${field.name}`} checked={Boolean(mine)} onCheckedChange={(on) => tick(field.key, on === true)} />
                <span className={mine ? "text-foreground" : "text-muted-foreground"}>{field.name}</span>
              </Label>
              {mine?.example && <span className="text-sm text-muted-foreground">In this video: {mine.example}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
