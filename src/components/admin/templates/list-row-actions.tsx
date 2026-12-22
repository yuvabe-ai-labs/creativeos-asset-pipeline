"use client";

import { ChevronDown, ChevronUp, X } from "lucide-react";
import { DisabledReason } from "@/components/nodes/disabled-reason";
import { Button } from "@/components/ui/button";

/** The move up, move down and remove buttons at the end of a row in an editable list. A `reason`
 *  turns Remove off and tells the person why on hover. */
export function ListRowActions({ index, count, labels, onMove, onRemove, reason = null }: {
  index: number;
  count: number;
  labels: { up: string; down: string; remove: string };
  onMove: (from: number, to: number) => void;
  onRemove: () => void;
  reason?: string | null;
}) {
  return (
    <span className="flex flex-none items-center justify-end text-muted-foreground">
      <Button type="button" variant="ghost" size="icon-sm" aria-label={labels.up} disabled={index === 0} onClick={() => onMove(index, index - 1)}>
        <ChevronUp strokeWidth={1.5} />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={labels.down} disabled={index === count - 1} onClick={() => onMove(index, index + 1)}>
        <ChevronDown strokeWidth={1.5} />
      </Button>
      <DisabledReason reason={reason} className="inline-flex">
        <Button type="button" variant="ghost" size="icon-sm" aria-label={labels.remove} disabled={reason !== null} onClick={onRemove}>
          <X strokeWidth={1.5} />
        </Button>
      </DisabledReason>
    </span>
  );
}
