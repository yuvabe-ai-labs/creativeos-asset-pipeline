"use client";

import { useState } from "react";
import { Eraser } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/** "Clear chat" in the canvas copilot's header (D609): asks first, saying what clearing costs, then
 *  `onConfirm`. The panel decides when it is offered and when it is disabled. */
export function ClearChatButton({ disabled, onConfirm }: { disabled: boolean; onConfirm: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger
            render={<Button variant="ghost" size="icon-sm" aria-label="Clear chat" disabled={disabled} onClick={() => setOpen(true)} />}
          >
            <Eraser strokeWidth={1.5} />
          </TooltipTrigger>
          <TooltipContent side="bottom">Clear chat</TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear this canvas&apos;s copilot chat?</AlertDialogTitle>
            <AlertDialogDescription>
              It&apos;s cleared for everyone on this canvas, and Undo on earlier changes goes with it. Changes already on the canvas stay.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => { setOpen(false); onConfirm(); }}>
              Clear chat
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
