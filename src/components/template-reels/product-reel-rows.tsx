"use client";

import { ProductTypesInput } from "@/components/admin/templates/product-types-input";
import { LIMITS, type VariableAnswer } from "@/lib/products/schema";
import type { ScaffoldField } from "@/lib/templates/schema";

/** "For the reels": each row's values as chips a person removes or adds to. Every change goes
 *  through the answer rules, so a value the person removed stays removed. */
export function ProductReelRows({ rows, needed = [], onAdd, onRemove }: {
  rows: Array<{ field: ScaffoldField; answer: VariableAnswer }>;
  /** The names of the rows that still need an answer before the product can be added. */
  needed?: readonly string[];
  onAdd: (key: string, value: string) => void;
  onRemove: (key: string, value: string) => void;
}) {
  return (
    <ul className="flex flex-col divide-y divide-border/60">
      {rows.map(({ field, answer }) => {
        const values = answer.values.map((v) => v.value);
        const change = (next: string[]) => {
          if (next.length > values.length) onAdd(field.key, next[next.length - 1]);
          else {
            const gone = values.find((v) => !next.includes(v));
            if (gone !== undefined) onRemove(field.key, gone);
          }
        };
        return (
          <li key={field.key} className="grid gap-x-3 gap-y-1.5 py-[9px] sm:grid-cols-[10.5rem_minmax(0,1fr)] sm:items-center">
            <span className="flex flex-col text-sm text-foreground/80" title={field.hint || undefined}>
              {field.name}
              {needed.includes(field.name) && <span className="text-xs font-medium text-warning-text">Needs one</span>}
            </span>
            <ProductTypesInput
              types={values}
              onChange={change}
              placeholder="Add"
              chipLabel="Add"
              inputLabel={`Add to ${field.name}`}
              addLabel={`Add this to ${field.name}`}
              maxLength={LIMITS.value}
              noteFor={(v) => (answer.values.find((x) => x.value === v)?.source === "suggested" ? "Suggested" : undefined)}
            />
          </li>
        );
      })}
    </ul>
  );
}
