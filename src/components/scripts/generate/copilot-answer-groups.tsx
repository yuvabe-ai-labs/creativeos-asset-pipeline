"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { REPLY_CHIP_CLASS, REPLY_CHIP_SELECTED_CLASS } from "@/components/copilot/reply-chip";
import { answersMessage, type AnswerGroupView, type AnswerOption } from "@/lib/scripts/copilot/answer-groups";
import { cn } from "@/lib/utils";

/** D613 — answers to the script's open items under the copilot's newest reply, grouped by the item
 *  each answers. One pick per group; nothing is sent until Send, which sends every pick as one
 *  message. An option that fills the box (a date to type) is never a pick. */
export function CopilotAnswerGroups({ groups, onSend, onFill }: {
  groups: AnswerGroupView[];
  onSend: (text: string) => void;
  onFill: (text: string) => void;
}) {
  const [picked, setPicked] = useState<Record<string, string>>({});
  if (groups.length === 0) return null;
  // A group can go while its pick is held (the person settled the item by hand): only picks for
  // what is still shown count.
  const picks = Object.fromEntries(
    groups.flatMap((g) => (g.options.some((o) => o.fill === undefined && o.label === picked[g.itemId]) ? [[g.itemId, picked[g.itemId]]] : [])),
  );
  const count = Object.keys(picks).length;

  const choose = (group: AnswerGroupView, option: AnswerOption) => {
    const clear = option.fill !== undefined || picked[group.itemId] === option.label;
    if (option.fill !== undefined) onFill(option.fill);
    setPicked((held) => {
      const rest = Object.fromEntries(Object.entries(held).filter(([itemId]) => itemId !== group.itemId));
      return clear ? rest : { ...rest, [group.itemId]: option.label };
    });
  };

  return (
    <div aria-label="Answers to the open items" className="-mt-1 flex flex-col gap-3 px-4 pb-4">
      {groups.map((group) => (
        <div key={group.itemId} role="group" aria-label={group.label} className="flex flex-col gap-1.5">
          <p className="text-xs font-medium text-muted-foreground">{group.label}</p>
          <div className="flex flex-wrap gap-1.5">
            {group.options.map((option) => {
              const selected = option.fill === undefined && picks[group.itemId] === option.label;
              return (
                <Button
                  key={option.label}
                  variant="outline"
                  size="xs"
                  aria-pressed={option.fill === undefined ? selected : undefined}
                  className={cn(REPLY_CHIP_CLASS, selected && REPLY_CHIP_SELECTED_CLASS)}
                  onClick={() => choose(group, option)}
                >
                  {option.label}
                </Button>
              );
            })}
          </div>
        </div>
      ))}
      {count > 0 && (
        <Button size="sm" className="self-end" onClick={() => { onSend(answersMessage(groups, picks)); setPicked({}); }}>
          Send {count} {count === 1 ? "answer" : "answers"}
        </Button>
      )}
    </div>
  );
}
