"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const NARRATOR = "narrator";
const SOMEONE_ELSE = "__someone-else__";

/** "Voiceover · off-screen" for the narrator; "Asha · on camera", or (D640) "Asha · off-screen
 *  voice" when the line is her voice over shots she is not in. */
export const speakerLabel = (speaker: string, offScreen = false) => {
  const s = speaker.trim() || NARRATOR;
  if (s === NARRATOR) return "Voiceover · off-screen";
  return offScreen ? `${s} · off-screen voice` : `${s} · on camera`;
};

// D640 — a person is two options: on camera, or their voice off-screen. Encoded in the value.
const OFF = "off:";
const ON = "on:";
const optionLabel = (o: string) => {
  if (o === SOMEONE_ELSE) return "Someone else…";
  if (o.startsWith(OFF)) return speakerLabel(o.slice(OFF.length), true);
  if (o.startsWith(ON)) return speakerLabel(o.slice(ON.length), false);
  return speakerLabel(o);
};

// D472 — who says a line, picked rather than typed: the narrator off-screen, or one of the people
// on this canvas on camera. A free-text box let "narrator" stand for a line the script puts in a
// person's mouth, and the model then spoke it from the person anyway. A speaker already on a line
// that is not on the canvas (a parse's own name) stays in the list, so nothing is lost.
// D476 — "Someone else…" types a name the list does not have yet (a character introduced later).
export function VoSpeakerSelect({ value, offScreen = false, people, onChange }: {
  value: string;
  /** D640 — whether the line is shown as the person's off-screen voice (picked, or worked out). */
  offScreen?: boolean;
  people: readonly string[];
  /** `offScreen` is true when a person's off-screen voice was picked; false for on camera. */
  onChange: (speaker: string, offScreen: boolean) => void;
}) {
  const [typing, setTyping] = useState(false);
  const [name, setName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const speaker = value.trim() || NARRATOR;
  const current = speaker === NARRATOR ? NARRATOR : `${offScreen ? OFF : ON}${speaker}`;
  const names = [...new Set([...people, speaker].filter((p) => p && p !== NARRATOR))];
  const options = [NARRATOR, ...names.flatMap((n) => [`${ON}${n}`, `${OFF}${n}`]), SOMEONE_ELSE];

  // The select hands focus back to its trigger as it closes, which lands AFTER this field mounts:
  // an autoFocus here was blurred at once and an empty blur closed the field, so "Someone else…"
  // looked like it did nothing. Focus once the close has settled, and never close on an empty blur.
  useEffect(() => {
    if (!typing) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 120);
    return () => window.clearTimeout(t);
  }, [typing]);

  if (typing) {
    const commit = () => {
      if (!name.trim()) return;
      setTyping(false);
      onChange(name.trim(), false);
    };
    return (
      <Input
        ref={inputRef}
        value={name}
        placeholder="Their name, then Enter (Esc to cancel)"
        aria-label="Who says this line"
        onChange={(e) => setName(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") { e.stopPropagation(); setTyping(false); }
        }}
        className="nodrag h-7 w-64 px-2 text-xs"
      />
    );
  }

  return (
    <Select
      value={current}
      onValueChange={(v) => {
        if (v === SOMEONE_ELSE) { setName(""); setTyping(true); return; }
        if (!v) return;
        if (v.startsWith(OFF)) onChange(v.slice(OFF.length), true);
        else if (v.startsWith(ON)) onChange(v.slice(ON.length), false);
        else onChange(v, false);
      }}
    >
      <SelectTrigger size="sm" aria-label="Who says this line" className="nodrag h-7 w-fit gap-1.5 border-dashed px-2 text-xs">
        <SelectValue>{optionLabel(current)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o} value={o} className="text-xs">{optionLabel(o)}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
