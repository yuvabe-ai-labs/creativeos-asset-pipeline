"use client";

import { EditableField } from "@/components/nodes/editable-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FixedAnswer } from "@/lib/products/schema";
import { sourceLabel } from "@/lib/products/answers";
import type { ScaffoldField } from "@/lib/templates/schema";
import { cn } from "@/lib/utils";

const ROW = "grid gap-x-3 gap-y-1 sm:grid-cols-[10.5rem_minmax(0,1fr)_7.5rem] sm:items-center";

/** The product's details, one answer each: the product type first, picked from the category's own
 *  list, then every other detail with where its answer came from. An empty one says Not found. */
export function ProductDetailRows({ productTypes, productType, rows, onProductType, onChange }: {
  productTypes: string[];
  productType: string;
  rows: Array<{ field: ScaffoldField; answer: FixedAnswer }>;
  onProductType: (type: string) => void;
  onChange: (key: string, value: string) => void;
}) {
  return (
    <ul className="flex flex-col divide-y divide-border/60">
      <li className={cn(ROW, "py-[9px]")}>
        <span className="text-sm text-foreground/80">Product type</span>
        <Select value={productType || null} onValueChange={(v) => v && onProductType(v)}>
          <SelectTrigger className="w-full max-w-64" aria-label="Product type">
            <SelectValue>{productType || "Pick the product type"}</SelectValue>
          </SelectTrigger>
          <SelectContent>{productTypes.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
        </Select>
      </li>
      {rows.map(({ field, answer }) => {
        const empty = !answer.value.trim();
        return (
          <li key={field.key} className={cn(ROW, "py-[9px]")}>
            <span className="text-sm text-foreground/80">{field.name}</span>
            <EditableField value={answer.value} placeholder="Type it in" ariaLabel={field.name} className={cn("text-sm", empty && "w-full rounded-lg border border-dashed border-input px-2.5 py-1 text-muted-foreground")} onCommit={(v) => onChange(field.key, v)} />
            <span className={cn("text-xs", empty ? "font-medium text-warning-text" : "text-muted-foreground")}>
              {sourceLabel(answer.source, answer.value)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
