import { Zap } from "lucide-react";

/**
 * Credits spent, as one figure with what it covers: the canvas header's "Canvas Consumption", the
 * Scripts library's "Scripting Consumption" (D653) and the Avatars library's "Avatar Consumption"
 * (D654). One look for the same concept on every page.
 * Renders nothing for zero, so a client or canvas that has spent nothing shows no empty chip.
 */
export function CreditsUsed({ credits, label }: { credits: number; label: string }) {
  if (credits <= 0) return null;
  return (
    <div className="flex items-center gap-2">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Zap className="size-3.5" strokeWidth={1.5} />
      </span>
      <span className="font-display text-base leading-none font-semibold tabular-nums text-foreground">
        {credits.toLocaleString()}
      </span>
      <span className="text-sm leading-none text-muted-foreground">{label}</span>
    </div>
  );
}
