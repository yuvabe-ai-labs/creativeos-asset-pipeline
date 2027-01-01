"use client";

import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** The resolution a clip is made at (D737): the one chosen shows, and the arrow beside it opens the
 *  others the model makes. One button, drawn in two parts. A model with one resolution has no arrow. */
export function ResolutionChoice({ value, others, disabled, onChange }: {
  value: string;
  /** The model's other resolutions, in its own order. */
  others: string[];
  disabled?: boolean;
  onChange: (resolution: string) => void;
}) {
  if (others.length === 0) {
    return <span className="inline-flex h-8 items-center self-start rounded-lg border px-2.5 text-[0.8rem] font-medium text-foreground tabular-nums">{value}</span>;
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="gap-0 self-start p-0 tabular-nums" disabled={disabled} aria-label={`Resolution: ${value}. Choose another`} />}>
        <span className="px-2.5">{value}</span>
        <span className="flex h-full items-center border-l px-1.5"><ChevronDown strokeWidth={1.5} aria-hidden /></span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" aria-label="Other resolutions" className="min-w-28">
        {others.map((r) => <DropdownMenuItem key={r} className="tabular-nums" onClick={() => onChange(r)}>{r}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
