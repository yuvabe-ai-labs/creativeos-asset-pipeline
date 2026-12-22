"use client";

import { X } from "lucide-react";
import { DisabledReason } from "@/components/nodes/disabled-reason";
import { Button } from "@/components/ui/button";

/** The remove button at the end of a row in an editable list. A `reason` turns it off and tells
 *  the person why on hover. */
export function ListRowActions({ label, onRemove, reason = null }: {
  /** What the button removes, for screen readers ("Remove Concern"). */
  label: string;
  onRemove: () => void;
  reason?: string | null;
}) {
  return (
    <span className="flex flex-none items-center justify-end text-muted-foreground">
      <DisabledReason reason={reason} className="inline-flex">
        <Button type="button" variant="ghost" size="icon-sm" aria-label={label} disabled={reason !== null} onClick={onRemove}>
          <X strokeWidth={1.5} />
        </Button>
      </DisabledReason>
    </span>
  );
}
