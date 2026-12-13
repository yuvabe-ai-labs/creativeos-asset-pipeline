"use client";

import { useState } from "react";
import { Undo2 } from "lucide-react";
import { APPROVE_OFF_REASON, GatedButton } from "@/components/permissions/gated-button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

// D347 — Reopen sends the script back to Generate, where its text is edited (spec 2). It needs
// Approve; without it the button shows disabled with whom to ask (D602).
export function ReopenDialog({ busy, onConfirm, allowed = true }: { busy: boolean; onConfirm: () => void; allowed?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <GatedButton allowed={allowed} offReason={APPROVE_OFF_REASON} variant="outline" disabled={busy} onClick={() => setOpen(true)}>
        <Undo2 className="size-4" strokeWidth={1.5} />
        Reopen
      </GatedButton>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reopen in Generate?</AlertDialogTitle>
            <AlertDialogDescription>
              The script goes back to Generate so its text can change. Avatars and panels are kept; the panels of
              shots that change are marked out of date when it comes back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setOpen(false); onConfirm(); }}>Reopen</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
