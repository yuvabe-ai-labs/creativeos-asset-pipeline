"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { useCreditSettings, useImageModels, useModelPrice } from "@/hooks/queries/ai-models";
import { estimateSheetCredits } from "@/lib/avatars/generation";
import type { Avatar } from "@/lib/avatars/schema";
import { estimateMakeCredits, nextMakerStep } from "@/lib/scripts/visualise/maker";
import { CAST_INSTRUCTIONS_MAX } from "@/lib/scripts/visualise/constants";

// Spec §5.2 — AI-generated: made from the person's description, with avatar instructions and
// Regenerate avatar. A generated face that belongs to the library changes in every script.
export function CastSlotAiMaker({ avatar, modelId, busy, onMake }: {
  /** The linked avatar when its face is generated (or it has none yet); otherwise null. */
  avatar: Avatar | null;
  /** The image model chosen under Advanced, for the cost. */
  modelId: string;
  busy: boolean;
  onMake: (instructions: string, fresh: boolean) => void;
}) {
  const { price } = useModelPrice(modelId);
  const images = useImageModels();
  const settings = useCreditSettings();
  const [instructions, setInstructions] = useState("");
  const id = useId();
  const next = nextMakerStep(avatar);
  const hasFace = Boolean(avatar?.front);
  const makeCredits = estimateMakeCredits(images, price, settings, modelId);
  const sheetCredits = estimateSheetCredits(images, price, modelId, settings);

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id} className="text-xs text-muted-foreground">Avatar instructions</Label>
      {/* The instructions get room to wrap (three lines); the buttons sit below, on the right. */}
      <div className="flex flex-col gap-2">
        <Textarea
          id={id}
          value={instructions}
          maxLength={CAST_INSTRUCTIONS_MAX}
          rows={3}
          disabled={busy}
          className="text-sm"
          placeholder="Instructions, e.g. greyer at the temples"
          onChange={(e) => setInstructions(e.target.value)}
        />
        <div className="flex flex-wrap justify-end gap-2">
          {!hasFace ? (
            <Button disabled={busy || makeCredits === null} onClick={() => onMake(instructions, false)}>
              Make avatar <AvatarCreditCost credits={makeCredits} />
            </Button>
          ) : (
            <>
              {next === "views" && (
                <Button disabled={busy || sheetCredits === null} onClick={() => onMake("", false)}>
                  Make the four views <AvatarCreditCost credits={sheetCredits} />
                </Button>
              )}
              {next === "save" && <Button disabled={busy} onClick={() => onMake("", false)}>Save to Avatars</Button>}
              {/* D465 — primary is the next step to make the avatar; once it is made, Regenerate is
                  secondary (the next step is then its voice and preview). */}
              <Button variant="secondary" disabled={busy || makeCredits === null} onClick={() => onMake(instructions, true)}>
                Regenerate avatar <AvatarCreditCost credits={makeCredits} />
              </Button>
            </>
          )}
        </div>
      </div>
      {hasFace && avatar?.status === "ready" && (
        <p className="text-xs text-muted-foreground">Regenerating changes this avatar in every script that uses it.</p>
      )}
    </div>
  );
}
