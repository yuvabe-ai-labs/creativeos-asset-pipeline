"use client";

import { useCanvasCost } from "@/hooks/queries/canvas-cost";
import { CreditsUsed } from "@/components/shared/credits-used";

// The canvas's total spend. Shares one query with every node footer and Usage popover on the
// canvas; Canvas mounts its live refresh (useCanvasCostLiveUpdates), so a settled generation
// updates this figure without a reload (YUV-250).
// D653 — the canvas's own nodes only: scripting is counted on the client's Scripts page.
export function CanvasCostChip({ canvasId }: { canvasId: string }) {
  const { data } = useCanvasCost(canvasId);
  if (!data) return null;
  return <CreditsUsed credits={data.totalCredits} label="Canvas Consumption" />;
}
