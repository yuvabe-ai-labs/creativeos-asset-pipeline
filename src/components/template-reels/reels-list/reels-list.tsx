"use client";

import type { ReactNode } from "react";
import type { ReelRow } from "@/lib/reels/schema";
import { ReelListRow } from "./reel-list-row";
import { groupReels } from "./use-reels-view";

/** The Reels list (D664): the same list inside a brand and across brands, grouped by who has to
 *  act next. It has no filter: every reel the person may see is listed. */
export function ReelsList({ rows, showBrand, emptyAction }: {
  rows: ReelRow[];
  /** Across brands each row names its brand. */
  showBrand: boolean;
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
  const groups = groupReels(rows);

  return (
    <div className="flex flex-col gap-6">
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
