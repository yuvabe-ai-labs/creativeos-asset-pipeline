import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One titled set of choices in the Make it section: a white card on the section's tinted band. */
export function ChoiceGroup({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={cn("flex min-w-0 flex-col gap-3.5 rounded-xl border bg-background p-4", className)}>
      <h4 className="font-sans text-[0.8125rem] font-semibold text-foreground">{title}</h4>
      {children}
    </section>
  );
}
