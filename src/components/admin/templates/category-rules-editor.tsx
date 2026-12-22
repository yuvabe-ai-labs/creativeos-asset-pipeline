"use client";

import { RULES_NOTE, rulesSummary } from "@/lib/admin/templates-page";
import { moveItem } from "@/lib/templates/fields";
import { LIMITS } from "@/lib/templates/schema";
import { AddChip } from "@/components/admin/models/add-chip";
import { Input } from "@/components/ui/input";
import { ListRowActions } from "./list-row-actions";

/** Set up 2: the rules every reel of a category follows, one line each. Rows can be edited, moved
 *  and removed. A long list gets a note, because each rule then counts for less. */
export function CategoryRulesEditor({ categoryName, rules, onChange }: { categoryName: string; rules: string[]; onChange: (next: string[]) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl font-semibold">Rules for every {categoryName} reel</h2>
        <span className="text-[0.8125rem] text-muted-foreground">{rulesSummary(rules)}</span>
      </div>
      <p className="text-sm text-muted-foreground">True for any product in {categoryName}, whatever the concept. Every idea and script follows them.</p>
      {rules.length > LIMITS.rulesNoteAfter && <p className="text-sm text-muted-foreground">{RULES_NOTE}</p>}
      <ul className="flex flex-col">
        {rules.map((rule, i) => (
          <li key={i} className="flex items-center gap-3 border-t border-border/60 py-1.5">
            <Input
              value={rule}
              maxLength={LIMITS.rule}
              placeholder="Write a rule"
              aria-label={`Rule ${i + 1}`}
              onChange={(e) => onChange(rules.map((r, at) => (at === i ? e.target.value : r)))}
            />
            <ListRowActions
              index={i}
              count={rules.length}
              labels={{ up: `Move rule ${i + 1} up`, down: `Move rule ${i + 1} down`, remove: `Remove rule ${i + 1}` }}
              onMove={(from, to) => onChange(moveItem(rules, from, to))}
              onRemove={() => onChange(rules.filter((_, at) => at !== i))}
            />
          </li>
        ))}
      </ul>
      <AddChip label="Add a rule" className="mt-1.5 rounded-lg px-3.5 text-sm font-semibold" disabled={rules.length >= LIMITS.rules} onClick={() => onChange([...rules, ""])} />
    </div>
  );
}
