"use client";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCreditSettings, useImageModels, useModelPrice } from "@/hooks/queries/ai-models";
import { estimateLookEditCredits, estimateSheetCredits } from "@/lib/avatars/generation";
import { AVATAR_SHEET_GUIDANCE_MAX } from "@/lib/avatars/constants";
import { AvatarCreditCost } from "./avatar-credit-cost";

// D395 — makes the turnaround sheet from the front image, and the four views cut from it. The
// model is the look's own (sheetModelFor), so there is no picker. D650 — an optional direction
// sits above the button; left blank, only the views are made, exactly as before. D651 — with a
// direction typed (and a generated look), the look is changed with it first, so the look and the
// views match.
export function AvatarSheetGenerate({
  label, generating, phase, disabled, modelId, guidance, onGuidanceChange, canChangeLook, onGenerate,
}: {
  /** "Generate the four views" or "Regenerate the four views". */
  label: string;
  generating: boolean;
  /** Which part of the run is going: the look, then the views. */
  phase: "look" | "views" | null;
  disabled: boolean;
  /** The model the look was made with, else the sheet default (sheetModelFor). */
  modelId: string;
  guidance: string;
  onGuidanceChange: (guidance: string) => void;
  /** The look is AI-generated. A real person's photo is never changed here. */
  canChangeLook: boolean;
  onGenerate: (modelId: string, guidance: string, alsoLook: boolean) => void;
}) {
  const { price } = useModelPrice(modelId);
  const images = useImageModels();
  const settings = useCreditSettings();
  const changing = canChangeLook && guidance.trim().length > 0;
  const sheetCredits = estimateSheetCredits(images, price, modelId, settings);
  const lookCredits = changing ? estimateLookEditCredits(images, price, modelId, settings) : 0;
  const credits = sheetCredits === null || lookCredits === null ? null : sheetCredits + lookCredits;
  const busyLabel = phase === "look" ? "Changing the look…" : "Generating the views…";

  return (
    <div className="flex flex-col items-start gap-3">
      <div className="flex w-full flex-col gap-1.5">
        <Label htmlFor="avatar-sheet-guidance">
          Direction for the views <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea
          id="avatar-sheet-guidance"
          value={guidance}
          maxLength={AVATAR_SHEET_GUIDANCE_MAX}
          rows={2}
          disabled={generating}
          placeholder="Pose, how the outfit falls, a detail to keep in every view"
          onChange={(e) => onGuidanceChange(e.target.value)}
        />
      </div>
      {changing && (
        <p className="text-xs text-muted-foreground">
          Changes the front image first, keeping the face, then makes the views from it. Two images are billed.
        </p>
      )}
      <Button
        disabled={disabled || generating || credits === null}
        onClick={() => onGenerate(modelId, guidance, changing)}
      >
        {generating ? busyLabel : changing ? "Change the look and views" : label}
        <AvatarCreditCost credits={credits} />
      </Button>
    </div>
  );
}
