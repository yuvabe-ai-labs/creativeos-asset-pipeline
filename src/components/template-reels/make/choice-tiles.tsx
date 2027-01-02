"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** One tile of a row of choices: a small picture on the dark of a clip, and its name. */
export type ChoiceTile<T extends string> = { id: T; label: string; sample: ReactNode };

/** A row of tiles on a reel's board (board 3b): the caption styles, the transitions. A tile that is on
 *  has the primary border. A press is the whole action: nothing else is asked. */
export function ChoiceTiles<T extends string>({ items, isOn, onPress, disabled = false }: {
  items: ReadonlyArray<ChoiceTile<T>>;
  isOn: (id: T) => boolean;
  onPress: (id: T) => void;
  /** Shown as they are, and not to be changed. */
  disabled?: boolean;
}) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-3">
      {items.map(({ id, label, sample }) => {
        const on = isOn(id);
        return (
          <Button
            key={id} variant="outline" aria-pressed={on} disabled={disabled} onClick={() => onPress(id)}
            className={cn("h-auto flex-col items-stretch justify-start gap-1.5 rounded-xl border-2 p-2.5 text-left whitespace-normal", on && "border-primary")}
          >
            <span aria-hidden className="relative flex h-[76px] w-full items-center justify-center overflow-hidden rounded-lg bg-foreground/90 p-2">{sample}</span>
            <span className="font-semibold">{label}</span>
          </Button>
        );
      })}
    </div>
  );
}
