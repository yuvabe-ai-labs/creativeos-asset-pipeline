"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { LIMITS } from "@/lib/templates/schema";

/** The product types a category covers, as chips with one box to add another. The Add product
 *  page's "For the reels" rows use it too, with their own words and limit. */
export function ProductTypesInput({
  types, onChange, placeholder = "Add a type", inputLabel = "Add a product type", addLabel = "Add this type", maxLength = LIMITS.productType,
}: {
  types: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  /** What the box is, for screen readers. */
  inputLabel?: string;
  /** What its add button is, for screen readers. */
  addLabel?: string;
  maxLength?: number;
}) {
  const [draft, setDraft] = useState("");
  const name = draft.trim();
  const taken = types.some((t) => t.toLowerCase() === name.toLowerCase());
  const add = () => {
    if (!name || taken) return;
    onChange([...types, name]);
    setDraft("");
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {types.map((type) => (
        <span key={type} className="flex items-center gap-1 rounded-full bg-muted py-0.5 pl-3 pr-1 text-[0.8125rem]">
          {type}
          <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove ${type}`} onClick={() => onChange(types.filter((t) => t !== type))}>
            <X strokeWidth={1.5} />
          </Button>
        </span>
      ))}
      <InputGroup className="w-56 border-dashed border-primary/40">
        <InputGroupInput
          value={draft}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-label={inputLabel}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton aria-label={addLabel} disabled={!name || taken} onClick={add}>
            <Plus strokeWidth={1.5} />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </div>
  );
}
