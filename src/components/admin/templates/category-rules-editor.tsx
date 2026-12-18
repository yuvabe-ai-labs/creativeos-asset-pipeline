"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { RULES_NOTE, rulesSummary } from "@/lib/admin/templates-page";
import { moveItem } from "@/lib/templates/fields";
import { LIMITS } from "@/lib/templates/schema";
import { AddChip } from "@/components/admin/models/add-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Set up 2: the rules every reel of a category follows, one line each. Rows can be edited, moved
 *  and removed. A long list gets a note, because each rule then counts for less. */
export function CategoryRulesEditor({ categoryName, rules, onChange }: { categoryName: string; rules: string[]; onChange: (next: string[]) => void }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="font-semibold">Rules for every {categoryName} reel</h2>
        <span className="text-sm text-muted-foreground">{rulesSummary(rules)}</span>
      </div>
      {rules.length > LIMITS.rulesNoteAfter && <p className="text-sm text-muted-foreground">{RULES_NOTE}</p>}
      <ul className="flex flex-col gap-2">
        {rules.map((rule, i) => (
          <li key={i} className="flex items-center gap-2">
            <Input
              value={rule}
              maxLength={LIMITS.rule}
              placeholder="Write a rule"
              aria-label={`Rule ${i + 1}`}
              onChange={(e) => onChange(rules.map((r, at) => (at === i ? e.target.value : r)))}
            />
            <span className="flex flex-none items-center">
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move rule ${i + 1} up`} disabled={i === 0} onClick={() => onChange(moveItem(rules, i, i - 1))}>
                <ArrowUp strokeWidth={1.5} />
              </Button>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move rule ${i + 1} down`} disabled={i === rules.length - 1} onClick={() => onChange(moveItem(rules, i, i + 1))}>
                <ArrowDown strokeWidth={1.5} />
              </Button>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove rule ${i + 1}`} onClick={() => onChange(rules.filter((_, at) => at !== i))}>
                <Trash2 strokeWidth={1.5} />
              </Button>
            </span>
          </li>
        ))}
      </ul>
      <AddChip label="Add a rule" disabled={rules.length >= LIMITS.rules} onClick={() => onChange([...rules, ""])} />
    </div>
  );
}
