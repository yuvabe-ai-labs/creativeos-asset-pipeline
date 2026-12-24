"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { LIMITS } from "@/lib/templates/schema";

/** The product types a category covers, as chips with a dashed "+ Add" chip that opens one small
 *  box to type another. The Add product page's "For the reels" rows use it too, with their own
 *  words and limit. */
export function ProductTypesInput({
  types, onChange, placeholder = "Add a type", chipLabel = "Add a type", inputLabel = "Add a product type", addLabel = "Add this type", maxLength = LIMITS.productType,
  noteFor, disabled = false,
}: {
  types: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  /** The words on the dashed chip that opens the box. */
  chipLabel?: string;
  /** What the box is, for screen readers. */
  inputLabel?: string;
  /** What its add button is, for screen readers. */
  addLabel?: string;
  maxLength?: number;
  /** A small quiet word inside a chip, after its text: where that value came from, say. */
  noteFor?: (value: string) => string | undefined;
  /** No more can be added (the ones there can still be removed). */
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const name = draft.trim();
  const taken = types.some((t) => t.toLowerCase() === name.toLowerCase());
  const add = () => {
    if (!name || taken) return;
    onChange([...types, name]);
    setDraft(""); // the box stays open, so several can be typed in a row
  };
  const close = () => { setDraft(""); setOpen(false); };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {types.map((type) => (
        <span key={type} className="flex min-h-7 items-center gap-0.5 rounded-full bg-muted py-0.5 pl-3 pr-1 text-[0.8125rem]">
          {type}
          {noteFor?.(type) && <span className="pl-1 text-xs text-muted-foreground">{noteFor(type)}</span>}
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="size-5 rounded-full text-muted-foreground"
            aria-label={`Remove ${type}`}
            onClick={() => onChange(types.filter((t) => t !== type))}
          >
            <X className="size-3" strokeWidth={1.5} />
          </Button>
        </span>
      ))}
      {open ? (
        <InputGroup className="h-7 w-44 rounded-full border-dashed border-primary/40">
          <InputGroupInput
            autoFocus
            value={draft}
            maxLength={maxLength}
            placeholder={placeholder}
            aria-label={inputLabel}
            className="pl-3 text-[0.8125rem]"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => { if (!name) close(); }}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); add(); }
              if (e.key === "Escape") close();
            }}
          />
          <InputGroupAddon align="inline-end">
            {/* Kept from stealing focus, so the box does not close before the click lands. */}
            <InputGroupButton aria-label={addLabel} disabled={!name || taken} onMouseDown={(e) => e.preventDefault()} onClick={add}>
              <Plus strokeWidth={1.5} />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      ) : (
        <Button
          type="button"
          variant="ghost"
          aria-label={inputLabel}
          disabled={disabled}
          onClick={() => setOpen(true)}
          className="h-7 gap-1 rounded-full border border-dashed border-primary/40 px-2.5 text-[0.8125rem] font-semibold text-primary hover:bg-primary/5 hover:text-primary"
        >
          <Plus className="size-3" strokeWidth={2} />
          {chipLabel}
        </Button>
      )}
    </div>
  );
}
