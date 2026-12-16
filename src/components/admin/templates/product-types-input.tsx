"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { LIMITS } from "@/lib/templates/schema";

/** The product types a category covers, as chips with one box to add another. */
export function ProductTypesInput({ types, onChange }: { types: string[]; onChange: (next: string[]) => void }) {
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
        <span key={type} className="flex items-center gap-1 rounded-md border bg-muted/50 py-1 pl-2.5 pr-1 text-sm">
          {type}
          <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove ${type}`} onClick={() => onChange(types.filter((t) => t !== type))}>
            <X strokeWidth={1.5} />
          </Button>
        </span>
      ))}
      <InputGroup className="w-56 border-dashed border-primary/40">
        <InputGroupInput
          value={draft}
          maxLength={LIMITS.productType}
          placeholder="Add a type"
          aria-label="Add a product type"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton aria-label="Add this type" disabled={!name || taken} onClick={add}>
            <Plus strokeWidth={1.5} />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </div>
  );
}
