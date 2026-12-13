"use client";

import type { AttentionItem } from "@/lib/admin/models-list";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NeedsALookCard } from "./needs-a-look-card";

/**
 * "2 need a look" at the foot of the Models kinds column: opens the same Needs a look list the other
 * admin pages show. Nothing when there is nothing to look at. The models it names carry a dot.
 */
export function NeedsALookButton({ items }: { items: AttentionItem[] }) {
  if (!items.length) return null;
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="sm" className="justify-start gap-2 px-2.5 font-normal text-muted-foreground" />}>
        <span aria-hidden className="size-1.5 rounded-full bg-destructive" />
        <span>
          <span className="font-medium text-foreground tabular-nums">{items.length}</span> need{items.length === 1 ? "s" : ""} a look
        </span>
      </PopoverTrigger>
      <PopoverContent side="right" align="end" className="w-[28rem] max-w-[calc(100vw-2rem)] gap-0 overflow-hidden p-0">
        <NeedsALookCard items={items} className="max-h-[min(28rem,var(--available-height))] overflow-y-auto" />
      </PopoverContent>
    </Popover>
  );
}
