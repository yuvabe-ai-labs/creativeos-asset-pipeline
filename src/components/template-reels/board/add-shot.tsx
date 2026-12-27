"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AddShotForm } from "./add-shot-form";

/** The chip that adds a shot at a place in the list. It opens a box asking what the shot is for;
 *  the box closes once the shot is in, and keeps the note when it is refused. */
export function AddShot({ at, perSketch, mayGenerate, disabled, adding, onAdd }: {
  /** Where the shot goes: 0 is before the first. */
  at: number;
  perSketch: number | null;
  mayGenerate: boolean;
  disabled: boolean;
  adding: boolean;
  /** `done` closes the box; call it once the shot is added. */
  onAdd: (at: number, note: string, done: () => void) => void;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");

  function submit() {
    onAdd(at, note.trim(), () => { setOpen(false); setNote(""); });
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="ghost" size="xs" disabled={disabled} className="border border-dashed border-primary/40 text-primary hover:bg-primary/5 hover:text-primary" />}>
        <Plus strokeWidth={1.5} />
        Add a shot
      </PopoverTrigger>
      <PopoverContent align="center" className="w-80">
        <AddShotForm note={note} perSketch={perSketch} mayGenerate={mayGenerate} disabled={disabled} adding={adding} onNote={setNote} onSubmit={submit} />
      </PopoverContent>
    </Popover>
  );
}
