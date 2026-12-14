"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { generateAllLabel, type GenerateAllPlan } from "@/lib/scripts/visualise/state";
import type { StoryboardStyle } from "@/lib/scripts/schema";
import { STORYBOARD_STYLE_LABEL } from "./storyboard-style-toggle";

// D346 — Generate all shows its total first ("Redraw 9 panels · about N credits"), then runs.
// It sits once on the page, beside the storyboard it draws.
export function GenerateAllDialog({ plan, busy, onConfirm, label = "Generate all", size, style }: {
  plan: GenerateAllPlan;
  busy: boolean;
  onConfirm: () => void;
  /** D630 — the storyboard style, named on the button and in the dialog where it is chosen. */
  style?: StoryboardStyle;
  /** Piece 5.1 — the copilot's cards name the draw ("Draw 6 panels without them"); same dialog. */
  label?: string;
  size?: "sm";
}) {
  const [open, setOpen] = useState(false);
  const none = plan.shotIds.length === 0;
  return (
    <>
      <Button size={size} disabled={none || busy || plan.credits === null} onClick={() => setOpen(true)}>
        <Sparkles className="size-4" strokeWidth={1.5} />
        {busy ? "Drawing…" : style ? `${label} · ${STORYBOARD_STYLE_LABEL[style]}` : label}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{generateAllLabel(plan)}</AlertDialogTitle>
            <AlertDialogDescription>
              Every shot without a current panel is drawn{style === "real" ? " as a real picture" : style === "sketch" ? " as a sketch" : ""}, three at a time. Each panel is billed like any image.
              {plan.waiting > 0 && ` ${plan.waiting} shot${plan.waiting === 1 ? " waits" : "s wait"} for an avatar and ${plan.waiting === 1 ? "is" : "are"} left out.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={plan.credits === null} onClick={() => { setOpen(false); onConfirm(); }}>
              {plan.redraw ? "Redraw" : "Generate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
