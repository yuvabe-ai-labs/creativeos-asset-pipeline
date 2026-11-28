"use client";

import { useState } from "react";
import { useCanvasStore } from "@/components/canvas/canvas-store-provider";
import type { TargetState } from "@/hooks/use-follow-copilot";

/** A node's field as a copilot target (D520, D528), from the store's count of the copilot's changes
 *  to it. Highlighted only for a change made while it is on screen: a panel opened after a change
 *  shows the value, not a flash. One O(1) selector per field (performance rule 2). */
export function useCopilotMark(nodeId: string): TargetState {
  const count = useCanvasStore((s) => s.copilotMarks[nodeId] ?? 0);
  // The count when this field was first drawn: anything above it landed while it was on screen.
  const [seen] = useState(count);
  return { asking: false, writing: false, landed: count > seen ? count : null, version: count };
}
