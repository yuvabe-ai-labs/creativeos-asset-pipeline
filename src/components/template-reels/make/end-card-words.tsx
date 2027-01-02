"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { EndWords } from "@/lib/reels/schema";
import { END_LIMITS } from "../../../../public/reel-finish/end.mjs";

const FIELDS = [{ key: "line", label: "Line" }, { key: "button", label: "Button" }, { key: "where", label: "Where to buy" }] as const;

/** The end card's words (D742), corrected where they are read. They are saved as they are typed, and
 *  an empty one is left off the card. */
export function EndCardWords({ words, kept, onType, disabled, error }: {
  words: EndWords;
  /** The reel has words: only then did the app write any. */
  kept: boolean;
  onType: (key: keyof EndWords, value: string) => void;
  disabled: boolean;
  /** Why the words typed were not saved. */
  error: string | null;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-3">
      {kept && <p className="text-[0.8125rem] text-muted-foreground">The app wrote these words from the script. Fix anything that is wrong.</p>}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-3">
        {FIELDS.map(({ key, label }) => (
          <div key={key} className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor={`${id}-${key}`} className="text-xs font-semibold text-muted-foreground">{label}</Label>
            <Input id={`${id}-${key}`} value={words[key]} maxLength={END_LIMITS[key]} disabled={disabled} onChange={(e) => onType(key, e.target.value)} />
          </div>
        ))}
      </div>
      {error && <p role="alert" className="text-sm font-medium text-destructive-text">{error}</p>}
    </div>
  );
}
