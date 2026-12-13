"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { canvasCopilotKeys } from "@/hooks/queries/canvas-copilot";
import { readCopilotCollapsed, useCopilotCollapsed, writeCopilotCollapsed } from "@/hooks/use-copilot-collapsed";

/** The canvas copilot's fold memory: one per browser, for every canvas (D606). Open the first time. */
export const CANVAS_FOLD_KEY = "canvas";

/** How much of the editor's left the docked copilot takes: the shell's open width, or its rail. */
const DOCK_OPEN = "29rem";
const DOCK_FOLDED = "3rem";

const CopilotDockContext = createContext<string>(DOCK_OPEN);

/** Around the canvas editor: tells what sits beside the copilot (a node's detail panel) how wide it is. */
export function CopilotDockProvider({ children }: { children: ReactNode }) {
  const [collapsed] = useCopilotCollapsed(CANVAS_FOLD_KEY);
  return <CopilotDockContext.Provider value={collapsed ? DOCK_FOLDED : DOCK_OPEN}>{children}</CopilotDockContext.Provider>;
}

/** The docked copilot's width, as a CSS length. */
export function useCopilotDockInset(): string {
  return useContext(CopilotDockContext);
}

/** Ctrl+Space folds and unfolds the docked copilot from anywhere on the canvas (spec §4.4). Like the
 *  panel's own fold button, it does not fold while a turn is in flight. */
export function useCopilotFoldShortcut(canvasId: string) {
  const queryClient = useQueryClient();
  useEffect(() => {
    // `e.code` because `e.key` for Space is " ".
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.code === "Space" && !e.repeat) {
        e.preventDefault();
        const collapsed = readCopilotCollapsed(CANVAS_FOLD_KEY);
        if (!collapsed && queryClient.isMutating({ mutationKey: canvasCopilotKeys.turn(canvasId) }) > 0) return;
        writeCopilotCollapsed(CANVAS_FOLD_KEY, !collapsed);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [queryClient, canvasId]);
}
