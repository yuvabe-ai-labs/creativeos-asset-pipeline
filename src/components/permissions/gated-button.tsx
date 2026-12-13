"use client";

import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useCanvasPermissions } from "./client-permissions";

export const GENERATE_OFF_REASON = "Generating is turned off for you. Ask your agency owner.";
export const APPROVE_OFF_REASON = "Approving is turned off for you. Ask your agency owner.";
export const SHARE_OFF_REASON = "Sharing is turned off for you. Ask your agency owner.";

type Props = ComponentProps<typeof Button> & {
  /** Whether the person may do this, when it isn't the canvas's Generate (e.g. Approve on a script,
   *  or a page with no permission to check). Defaults to the canvas's Generate. */
  allowed?: boolean;
  /** What the tooltip says when `allowed` is false. Defaults to the Generate reason. */
  offReason?: string;
  /** Why the button is disabled for some other reason. The permission reason wins over it. */
  disabledReason?: string | null;
  /** The span the tooltip hangs on: a disabled button gets no pointer events. */
  triggerClassName?: string;
  tooltipSide?: "top" | "bottom";
};

// Spec §5, "one wrapper per pattern": every Generate on the canvas and in the editor, and any other
// action a person may not be allowed (Approve on a script). Without the permission the button shows
// disabled with the reason, so people know the feature exists and whom to ask, and are never left
// wondering where it went; it reads the canvas's permissions, so a node makes no check of its own. The reason is
// also in the markup (sr-only), since a disabled button can't be focused to reach its tooltip.
export function GatedButton({
  allowed: allowedProp,
  offReason = GENERATE_OFF_REASON,
  disabled = false,
  disabledReason = null,
  triggerClassName = "inline-block",
  tooltipSide = "top",
  ...props
}: Props) {
  const canGenerate = useCanvasPermissions().generate;
  const allowed = allowedProp ?? canGenerate;
  const reason = !allowed ? offReason : disabled ? disabledReason : null;
  const button = <Button {...props} disabled={!allowed || disabled} />;
  if (!reason) return button;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className={triggerClassName} />}>
        {button}
        <span className="sr-only">{reason}</span>
      </TooltipTrigger>
      <TooltipContent side={tooltipSide} className="max-w-56 text-center">{reason}</TooltipContent>
    </Tooltip>
  );
}
