import type { ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** One row of the Reels list, whatever it is a row of (a reel, a product being added): its name
 *  and facts, its state, what it has cost, and the one way into it. Everything it shows came with
 *  the list: a row asks for nothing. */
export function ListRowShell({ title, facts, label, failed, cost, href, action }: {
  title: string;
  /** Said under the name, joined with a middle dot; nulls are left out. */
  facts: Array<string | null>;
  label: string;
  /** The state is a failure: said in the destructive colour. */
  failed: boolean;
  /** The credits column; empty when the row has cost nothing. */
  cost?: ReactNode;
  href: string;
  action: string;
}) {
  return (
    <li className="grid items-center gap-x-4 gap-y-2 py-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)_4.5rem_auto]">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate font-medium">{title}</span>
        <span className="truncate text-[0.8125rem] text-muted-foreground">{facts.filter(Boolean).join(" · ")}</span>
      </div>
      <span className={cn("text-[0.8125rem]", failed ? "font-medium text-destructive-text" : "text-muted-foreground")}>{label}</span>
      {cost ?? <span aria-hidden />}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href={href} />}>{action}</Button>
      </div>
    </li>
  );
}
