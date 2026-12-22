"use client";

import type { ReactNode } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ReelRow } from "@/lib/reels/schema";
import { ReelListRow } from "./reel-list-row";
import { groupReels, type Whose } from "./use-reels-view";

/** The Reels list (D664): the same list inside a brand and across brands, grouped by who has to
 *  act next. Mine or Everyone is its only filter. */
export function ReelsList({ rows, showBrand, whose, onWhose, emptyAction }: {
  rows: ReelRow[];
  /** Across brands each row names its brand. */
  showBrand: boolean;
  whose: Whose;
  onWhose: (v: Whose) => void;
  /** What an empty list offers (inside a brand: From a template). */
  emptyAction?: ReactNode;
}) {
  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-foreground/80">No reels yet.</p>
        {emptyAction}
      </div>
    );
  }
  const groups = groupReels(rows, whose);

  return (
    <div className="flex flex-col gap-6">
      <Tabs value={whose} onValueChange={(v) => onWhose(v as Whose)}>
        <TabsList aria-label="Whose reels">
          <TabsTrigger value="mine">Mine</TabsTrigger>
          <TabsTrigger value="everyone">Everyone</TabsTrigger>
        </TabsList>
      </Tabs>
      {groups.length === 0 && <p className="text-foreground/80">You haven&apos;t started a reel yet.</p>}
      {groups.map((g) => (
        <section key={g.group} className="flex flex-col gap-1">
          <h2 className="text-eyebrow">{g.title} <span className="tabular-nums text-muted-foreground">{g.rows.length}</span></h2>
          <ul className="flex flex-col divide-y rounded-xl border bg-card px-[1.125rem] shadow-card">
            {g.rows.map((row) => <ReelListRow key={row.id} row={row} showBrand={showBrand} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}
