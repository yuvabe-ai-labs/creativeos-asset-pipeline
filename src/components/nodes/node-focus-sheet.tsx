"use client";

import type { CSSProperties, ReactNode } from "react";
import type { Dialog as SheetPrimitive } from "@base-ui/react/dialog";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useCopilotDockInset } from "@/components/canvas/copilot/copilot-dock-context";
import { isInsideCopilotDock } from "@/lib/canvas-copilot/panel";
import { cn } from "@/lib/utils";

// Every node's detail panel (its "focus view"). It opens to the right of the docked copilot and is
// modal to the canvas, not to the copilot (D577, spec §6.1, §6.6): the canvas behind it is dimmed
// and closes it when pressed, while the copilot beside it stays readable, typeable and clickable.

type CloseReason = SheetPrimitive.Root.ChangeEventReason;

const OUTSIDE_PRESS: CloseReason = "outside-press";
const FOCUS_OUT: CloseReason = "focus-out";

/** Whether a close Base UI asks for goes through. A press in the copilot dock, or focus moving into
 *  it, never closes the panel; Escape, the overlay over the canvas and the close buttons always do.
 *  (With the overlay drawn, Base UI only reports an outside press on the overlay itself; this is
 *  what keeps the dock safe whichever `modal` mode the panel runs in.) */
export function closesNodeFocusSheet(reason: CloseReason, event: Event | undefined): boolean {
  if (reason === OUTSIDE_PRESS) return !isInsideCopilotDock(event?.target ?? null);
  if (reason === FOCUS_OUT) return !isInsideCopilotDock((event as FocusEvent | undefined)?.relatedTarget ?? null);
  return true;
}

/** Starts the panel and its overlay at the docked copilot's right edge, from the large breakpoint
 *  (below it the copilot is not drawn). The popup's `inset-x-0` is scoped to `data-side`, so its
 *  `left` needs the same scope to win. */
export function dockOffset(inset: string): { className: string; style: CSSProperties } {
  return {
    className: "lg:left-[var(--dock)] lg:data-[side=bottom]:left-[var(--dock)]",
    style: { "--dock": inset } as CSSProperties,
  };
}

/** The panel's root. `trap-focus`: Tab stays inside the panel, but a click into the copilot keeps
 *  its focus there (Base UI only pulls focus back when the focused element disappears). */
export function NodeFocusSheet({ open, onOpenChange, children }: { open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  return (
    <Sheet
      open={open}
      modal="trap-focus"
      onOpenChange={(next, details) => {
        if (!next && !closesNodeFocusSheet(details.reason, details.event)) {
          details.cancel();
          return;
        }
        onOpenChange(next);
      }}
    >
      {children}
    </Sheet>
  );
}

/** The bottom sheet itself, ~92vh tall, beside the copilot. Each view adds its own classes. */
export function NodeFocusSheetContent({ className, children }: { className?: string; children: ReactNode }) {
  const dock = dockOffset(useCopilotDockInset());
  return (
    <SheetContent
      side="bottom"
      showCloseButton={false}
      overlayProps={{ className: dock.className, style: dock.style }}
      style={dock.style}
      className={cn("gap-0 overflow-hidden rounded-t-2xl bg-background data-[side=bottom]:h-[92vh]", dock.className, className)}
    >
      {children}
    </SheetContent>
  );
}
