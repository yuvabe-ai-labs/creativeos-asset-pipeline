"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** `name` is what a screen reader hears; `caption`, when given, is written under the picture. */
export type PictureChoice = { key: string; url: string; name: string; caption?: string };

/** A row of pictures, under a label when its group's title does not already say what they are. `tick`: each has a tick, as on the Add product page's
 *  pictures, and an unticked one reads faded. `pick`: each is pressed to choose it, and the chosen one
 *  has the primary border. */
export function PictureChoices({ label, note, kind, pictures, isOn, onPress, extra, disabled = false }: {
  label?: string;
  note?: string;
  kind: "tick" | "pick";
  pictures: PictureChoice[];
  isOn: (key: string) => boolean;
  onPress: (key: string) => void;
  /** One more tile at the end of the row (Upload). With it the row shows even with no pictures. */
  extra?: ReactNode;
  /** Shown as they are, and not to be changed (a clip is being made from them). */
  disabled?: boolean;
}) {
  if (pictures.length === 0 && !extra) return null;
  return (
    <div className="flex flex-col gap-1.5">
      {label && <span className="text-xs font-semibold text-muted-foreground">{label}</span>}
      {note && <p className="max-w-prose text-xs text-muted-foreground">{note}</p>}
      <div className="flex flex-wrap gap-2">
        {pictures.map((p) => {
          const on = isOn(p.key);
          return kind === "tick" ? (
            <Label key={p.key} className={cn("relative block aspect-[3/4] w-[84px] overflow-hidden rounded-lg border bg-muted transition-colors duration-200", disabled ? "cursor-default" : "cursor-pointer", on && "border-primary")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt="" loading="lazy" className={cn("size-full object-cover transition-opacity duration-200", !on && "opacity-60")} />
              <Checkbox checked={on} disabled={disabled} aria-label={p.name} onCheckedChange={() => onPress(p.key)} className="absolute left-1.5 top-1.5 bg-background" />
            </Label>
          ) : (
            <span key={p.key} className="flex w-[84px] flex-col gap-1">
              <Button
                variant="outline" aria-pressed={on} aria-label={p.name} disabled={disabled} onClick={() => onPress(p.key)}
                className={cn("aspect-[3/4] h-auto w-full overflow-hidden rounded-lg p-0", on && "border-2 border-primary")}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" loading="lazy" className="size-full object-cover" />
              </Button>
              {p.caption && <span title={p.caption} className="line-clamp-2 text-xs leading-snug text-muted-foreground">{p.caption}</span>}
            </span>
          );
        })}
        {extra}
      </div>
    </div>
  );
}
