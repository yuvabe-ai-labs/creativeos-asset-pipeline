"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { NodeMention } from "./use-node-mention";

/** The @-mention picker, as the old canvas composer drew it: above the message box when the person
 *  types "@", listing the canvas's nodes by handle, card name (a shot's "Shot 1") and what they show. The person drives it; the copilot never
 *  volunteers nodes here. */
export function MentionPicker({ mention }: { mention: NodeMention }) {
  const list = useRef<HTMLUListElement>(null);
  // Every matching node is listed (D646), so the arrows can move past what fits: keep the
  // highlighted row in view.
  useEffect(() => {
    if (!mention.open) return;
    list.current?.children[mention.index]?.scrollIntoView?.({ block: "nearest" });
  }, [mention.open, mention.index]);
  if (!mention.open) return null;
  return (
    <div className="absolute bottom-full left-0 right-0 z-10 mb-2 cursor-default overflow-hidden rounded-xl border border-border bg-background shadow-lg">
      <div className="text-eyebrow px-3 py-1.5 text-[10px] text-muted-foreground">Reference a node</div>
      <ul ref={list} className="max-h-56 overflow-y-auto overscroll-contain pb-1">
        {mention.options.map((o, i) => (
          <li key={o.id}>
            <Button
              variant="ghost"
              type="button"
              // onMouseDown (not onClick) + preventDefault keeps the message box focused, so the
              // caret survives the insertion.
              onMouseDown={(e) => {
                e.preventDefault();
                mention.insert(o);
              }}
              onMouseEnter={() => mention.setIndex(i)}
              className={cn(
                "h-auto w-full justify-start gap-2 rounded-none px-3 py-1.5 text-left text-sm font-normal text-foreground",
                i === mention.index ? "bg-primary/10 hover:bg-primary/10" : "hover:bg-muted",
              )}
            >
              <span className="text-eyebrow text-[9px] text-muted-foreground">{o.handle}</span>
              {o.label && <span className="shrink-0 font-medium">{o.label}</span>}
              <span className={cn("truncate", o.label && "text-muted-foreground")}>{o.name}</span>
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
