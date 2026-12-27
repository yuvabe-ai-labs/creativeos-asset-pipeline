"use client";

import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { GatedButton } from "@/components/permissions/gated-button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NOTE_MAX } from "@/lib/reels/constants";

/** The box an added shot is asked for in: what it is for, and the button that writes and draws it. */
export function AddShotForm({ note, perSketch, mayGenerate, disabled, adding, onNote, onSubmit }: {
  note: string;
  /** What one sketch costs; null while it is not known. */
  perSketch: number | null;
  mayGenerate: boolean;
  disabled: boolean;
  adding: boolean;
  onNote: (note: string) => void;
  onSubmit: () => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label className="flex-col items-start gap-2">
        What is this shot for?
        <Textarea value={note} onChange={(e) => onNote(e.target.value)} maxLength={NOTE_MAX} rows={3} readOnly={adding} />
      </Label>
      <GatedButton
        allowed={mayGenerate} size="sm" triggerClassName="block" className="w-full"
        disabled={disabled || adding || note.trim() === "" || perSketch === null}
        onClick={onSubmit}
      >
        {adding ? "Writing the shot…" : "Add shot"}
        {!adding && perSketch !== null && <span aria-hidden>·</span>}
        {!adding && <AvatarCreditCost credits={perSketch} />}
        {!adding && perSketch !== null && "credits"}
      </GatedButton>
    </div>
  );
}
