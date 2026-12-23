"use client";

import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";

/** The cost of these reels, in the same place on every step (D702): what they have cost so far
 *  and, where a press is offered, what that press will cost. */
export function ReelCostLine({ spent, next, nextLabel }: { spent: number; next: number | null; nextLabel: string | null }) {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        Spent so far <span aria-hidden>·</span> <AvatarCreditCost credits={spent} /> credits
      </span>
      {nextLabel && (
        <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
          {nextLabel}
          {next !== null && <span aria-hidden>·</span>}
          <AvatarCreditCost credits={next} />
          {next !== null && "credits"}
        </span>
      )}
    </p>
  );
}
