import { CircleCheck, Lock, Pencil } from "lucide-react";
import type { NextChange } from "@/lib/admin/credits-overview";
import { Button } from "@/components/ui/button";
import { CreditsRow } from "./credits-row";
import { NextChangeRow } from "./next-change-row";

/** "Credit settings" (D594, D603): Now, Next and the fixed credit rate, with the page's one action. */
export function CreditsCard({ now, next, onStart }: { now: { line: string; since: string }; next: NextChange | null; onStart: () => void }) {
  return (
    <section aria-labelledby="credit-settings-title" className="overflow-hidden rounded-xl border bg-card shadow-card">
      <div className="flex items-center gap-3 border-b border-border/60 px-4 py-3 md:px-5">
        <h2 id="credit-settings-title" className="flex-1 text-sm font-semibold">Credit settings</h2>
        <Button id="credits-change-start" variant="outline" size="sm" onClick={onStart}>
          <Pencil aria-hidden strokeWidth={1.5} />
          Change settings
        </Button>
      </div>
      <CreditsRow
        icon={<CircleCheck aria-hidden strokeWidth={1.5} className="size-4 text-muted-foreground/70" />}
        label={<span className="font-normal text-muted-foreground">Now</span>}
        action={<span className="text-xs text-muted-foreground">{now.since}</span>}
      >
        <span className="font-semibold">{now.line}</span>
      </CreditsRow>
      <NextChangeRow next={next} />
      <p className="flex items-center gap-1.5 bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground md:px-5">
        <Lock aria-hidden strokeWidth={1.5} className="size-3.5" />
        1 credit is $0.001 of what we pay, always.
      </p>
    </section>
  );
}
