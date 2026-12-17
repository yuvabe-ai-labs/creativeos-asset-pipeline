"use client";

import { ProductTypesInput } from "@/components/admin/templates/product-types-input";
import { LIMITS, type VariableAnswer } from "@/lib/products/schema";
import type { ScaffoldField } from "@/lib/templates/schema";

/** "For the reels": each row's values as chips a person removes or adds to. Every change goes
 *  through the answer rules, so a value the person removed stays removed. */
export function ProductReelRows({ rows, onAdd, onRemove }: {
  rows: Array<{ field: ScaffoldField; answer: VariableAnswer }>;
  onAdd: (key: string, value: string) => void;
  onRemove: (key: string, value: string) => void;
}) {
  return (
    <ul className="flex flex-col gap-4">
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
          <li key={field.key} className="flex flex-col gap-1.5">
            <div className="flex flex-col">
              <span className="text-sm font-medium">{field.name}</span>
              {field.hint && <span className="text-xs text-muted-foreground">{field.hint}</span>}
            </div>
            <ProductTypesInput
              types={values}
              onChange={change}
              placeholder="Add"
              inputLabel={`Add to ${field.name}`}
              addLabel={`Add this to ${field.name}`}
              maxLength={LIMITS.value}
            />
          </li>
        );
      })}
    </ul>
  );
}
