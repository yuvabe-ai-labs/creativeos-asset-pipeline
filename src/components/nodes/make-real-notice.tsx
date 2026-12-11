"use client";

import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

/** D626 — on a storyboard sketch's Composite: what Make real does, and the way into it. */
export function MakeRealNotice({ panel, names, onMakeReal }: { panel: string; names: string[]; onMakeReal: () => void }) {
  const from = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0] ?? "";
  return (
    <div className="flex items-center gap-3 rounded-xl border border-primary/25 bg-primary/5 px-3 py-2.5">
      <p className="min-w-0 flex-1 text-sm text-foreground">
        <span className="font-medium">This is the {panel} storyboard sketch.</span>{" "}
        <span className="text-muted-foreground">Make it a real picture with the same framing, from {from}.</span>
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onMakeReal}
        className="shrink-0 border-dashed border-primary/40 text-primary hover:bg-primary/5 hover:text-primary"
      >
        <Sparkles strokeWidth={1.5} /> Make it real
      </Button>
    </div>
  );
}
