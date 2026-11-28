"use client";

import { useRef, type CSSProperties, type ReactNode } from "react";
import type { Dialog as SheetPrimitive } from "@base-ui/react/dialog";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useCopilotDockInset } from "@/components/canvas/copilot/copilot-dock-context";
import { isInsideCopilotDock } from "@/lib/canvas-copilot/panel";
import { cn } from "@/lib/utils";

// Every node's detail panel (its "focus view"). It opens to the right of the docked copilot and is
// modal to the canvas, not to the copilot (D577, spec §6.1, §6.6). The dimmed overlay covers the
// whole window as before; the dock is stacked above it while a panel is open (canvas-copilot.tsx),
// so the copilot stays readable, typeable and clickable and a press on it never reaches the overlay.

type CloseReason = SheetPrimitive.Root.ChangeEventReason;

const OUTSIDE_PRESS: CloseReason = "outside-press";
const FOCUS_OUT: CloseReason = "focus-out";
const ESCAPE_KEY: CloseReason = "escape-key";

/** Whether a close Base UI asks for goes through. Nothing done in the copilot dock closes the panel:
 *  a press there, focus moving into it, or Escape typed there. Escape inside the panel, the overlay
 *  and the close buttons always do. (Base UI only reports an outside press on the overlay itself,
 *  which the dock sits above; this is the second guard, and the one a nested sheet relies on.) */
export function closesNodeFocusSheet(reason: CloseReason, event: Event | undefined): boolean {
  if (reason === OUTSIDE_PRESS || reason === ESCAPE_KEY) return !isInsideCopilotDock(event?.target ?? null);
  if (reason === FOCUS_OUT) return !isInsideCopilotDock((event as FocusEvent | undefined)?.relatedTarget ?? null);
  return true;
}

/** Whether the panel takes keyboard focus when it opens: not while the person is in the copilot (it
 *  opened the node, or they clicked one mid-message), so their typing stays where it was. */
export function takesInitialFocus(activeElement: Element | null): boolean {
  return !isInsideCopilotDock(activeElement);
}

/** Starts the panel at the docked copilot's right edge, from the large breakpoint (below it the
 *  copilot is not drawn). The bottom sheet's `inset-x-0` is scoped to `data-side`, so its `left`
 *  needs the same scope to win. */
export function dockOffset(inset: string): { className: string; style: CSSProperties } {
  return {
    className: "lg:data-[side=bottom]:left-[var(--dock)]",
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

/** The panel itself, with a stable `data-node-focus-sheet` hook: globals.css drops the copilot dock
 *  back under the dialog layer while this panel has a dialog of its own open (a dirty-confirm).
 *  - `bottom` (every focus view): ~92vh tall, beside the copilot. Each view adds its own classes.
 *  - `right` (the Brand KB node): SheetContent's own right sheet, close button included. At most
 *    `sm:max-w-md` (28rem) wide, so from lg (64rem) up it never reaches the 29rem dock: no offset. */
export function NodeFocusSheetContent({ side = "bottom", className, children }: { side?: "bottom" | "right"; className?: string; children: ReactNode }) {
  const dock = dockOffset(useCopilotDockInset());
  const popupRef = useRef<HTMLDivElement>(null);
  // Base UI's default, unless focus is in the copilot: the popup itself on touch (no virtual
  // keyboard), else its first tabbable.
  const initialFocus = (type: string) => (!takesInitialFocus(document.activeElement) ? false : type === "touch" ? popupRef.current : true);
  if (side === "right") {
    return (
      <SheetContent ref={popupRef} data-node-focus-sheet="" side="right" initialFocus={initialFocus} className={className}>
        {children}
      </SheetContent>
    );
  }
  return (
    <SheetContent
      ref={popupRef}
      data-node-focus-sheet=""
      side="bottom"
      showCloseButton={false}
      initialFocus={initialFocus}
      style={dock.style}
      className={cn("gap-0 overflow-hidden rounded-t-2xl bg-background data-[side=bottom]:h-[92vh]", dock.className, className)}
    >
      {children}
    </SheetContent>
  );
}
