"use client";

import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** The product types a concept suits, as chips. Only the category's own types can be added, so
 *  "+ Add a type" opens a list of the ones not yet chosen. */
export function ConceptTypeChips({ chosen, categoryTypes, onChange }: {
  chosen: string[];
  categoryTypes: string[];
  onChange: (next: string[]) => void;
}) {
  const left = categoryTypes.filter((t) => !chosen.includes(t));
  // Kept in the category's order, whatever order they were added in.
  const add = (type: string) => onChange(categoryTypes.filter((t) => t === type || chosen.includes(t)));
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {chosen.map((type) => (
        <span key={type} className="flex min-h-7 items-center gap-0.5 rounded-full bg-muted py-0.5 pl-3 pr-1 text-[0.8125rem]">
          {type}
          <Button type="button" variant="ghost" size="icon-xs" className="size-5 rounded-full text-muted-foreground" aria-label={`Remove ${type}`} onClick={() => onChange(chosen.filter((t) => t !== type))}>
            <X className="size-3" strokeWidth={1.5} />
          </Button>
        </span>
      ))}
      {left.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button type="button" variant="ghost" className="h-7 gap-1 rounded-full border border-dashed border-primary/40 px-2.5 text-[0.8125rem] font-semibold text-primary hover:bg-primary/5 hover:text-primary">
                <Plus className="size-3" strokeWidth={2} /> Add a type
              </Button>
            }
          />
          <DropdownMenuContent align="start" className="min-w-44">
            {left.map((type) => <DropdownMenuItem key={type} onClick={() => add(type)}>{type}</DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
