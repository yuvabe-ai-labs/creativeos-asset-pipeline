"use client";

import { ProductTypesInput } from "@/components/admin/templates/product-types-input";
import { LIMITS, type VariableAnswer } from "@/lib/products/schema";

/** What a reel may say about the product (D684): lines found on its page or its pack, and the ones
 *  a person adds. Every change goes through the answer rules, so a removed line stays removed. */
export function ProductClaims({ answer, onAdd, onRemove }: {
  answer: VariableAnswer;
  onAdd: (value: string) => void;
  onRemove: (value: string) => void;
}) {
  const values = answer.values.map((v) => v.value);
  const change = (next: string[]) => {
    if (next.length > values.length) onAdd(next[next.length - 1]);
    else {
      const gone = values.find((v) => !next.includes(v));
      if (gone !== undefined) onRemove(gone);
    }
  };
  return (
    <div className="flex flex-col gap-2 border-t border-border/60 pt-3">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm text-foreground/80">What a reel may say about it</span>
        <span className="text-[0.8125rem] text-muted-foreground">Only what the page or the pack says. Reels claim nothing else.</span>
      </div>
      <ProductTypesInput
        types={values}
        onChange={change}
        placeholder="Add"
        chipLabel="Add"
        inputLabel="Add what a reel may say"
        addLabel="Add this line"
        maxLength={LIMITS.claim}
        disabled={values.length >= LIMITS.claims}
        noteFor={(v) => (answer.values.find((x) => x.value === v)?.source === "you" ? "You" : undefined)}
      />
    </div>
  );
}
