import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One titled set of choices in the Make it section: a white card on the section's tinted band.
 *  `aside` sits at the end of the title's row (a clip's versions and its three dots). */
export function ChoiceGroup({ title, aside, className, children }: { title: string; aside?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={cn("flex min-w-0 flex-col gap-3.5 rounded-xl border bg-background p-4", className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <h4 className="font-sans text-[0.8125rem] font-semibold text-foreground">{title}</h4>
        {aside && <div className="flex flex-wrap items-center gap-1.5">{aside}</div>}
      </div>
      {children}
    </section>
  );
}
