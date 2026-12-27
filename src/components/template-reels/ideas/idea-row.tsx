"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { ReelIdea } from "@/lib/reels/schema";
import { cn } from "@/lib/utils";
import { IdeaShots } from "./idea-shots";

/** One idea: a box to tick, what it is about, and its shots on request. */
export function IdeaRow({ idea, ticked, canTick, onToggle }: { idea: ReelIdea; ticked: boolean; canTick: boolean; onToggle: () => void }) {
  const [open, setOpen] = useState(false);
  const id = `idea-${idea.id}`;

  return (
    <li className="flex flex-col gap-2.5 py-3.5">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3">
        <Checkbox id={id} checked={ticked} disabled={!ticked && !canTick} onCheckedChange={onToggle} className="mt-0.5" />
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor={id} className="text-[0.9375rem] leading-snug font-semibold">{idea.title}</Label>
          {idea.premise && <p className="text-sm leading-snug text-foreground/80">{idea.premise}</p>}
          <p className="text-[0.8125rem] text-muted-foreground">
            {idea.angle.map((a) => a.value).join(" · ")}
            <span className="mx-1.5" aria-hidden>·</span>
            {idea.place}
          </p>
          {idea.story && <p className="text-[0.8125rem] text-foreground/80">From your story: {idea.story}</p>}
          {idea.breaks && <p className="text-[0.8125rem] font-medium text-warning-text">Breaks a rule: {idea.breaks}</p>}
        </div>
        <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? "Hide shots" : `Show ${idea.shots.length} shots`}
          <ChevronDown className={cn("transition-transform duration-200", open && "rotate-180")} strokeWidth={1.5} aria-hidden />
        </Button>
      </div>
      {open && <IdeaShots shots={idea.shots} />}
    </li>
  );
}
