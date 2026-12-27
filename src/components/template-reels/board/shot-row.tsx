"use client";

import type { ReactNode } from "react";
import { toast } from "sonner";
import { REEL_LIMITS } from "@/lib/reels/constants";
import { paceWarning } from "@/lib/reels/pace";
import type { Reel, ReelShot, ShotTextKey } from "@/lib/reels/schema";
import { ShotSketch } from "./shot-sketch";
import { ShotText } from "./shot-text";

const SECONDS_RULE = `Seconds are a whole number from 1 to ${REEL_LIMITS.seconds}.`;

/** One shot of a rough board (board 3a): its sketch with Redraw on the left, every word of it on
 *  the right. A word is changed in place; changing it never redraws the sketch (spec item 26). */
export function ShotRow({ shot, reel, busy, locked = false, perSketch, mayGenerate, number: place, tools, changed = [], rewritten = [], rewriting = false, changing = false, redraws = 0, onSave, onRedraw }: {
  shot: ReelShot;
  reel: Pick<Reel, "sound" | "onScreen">;
  busy: boolean;
  /** The script is being written: the words are shown but can't be changed until it is in. */
  locked?: boolean;
  perSketch: number | null;
  mayGenerate: boolean;
  /** Its place in the list, from 1; without it, its stored place. */
  number?: number;
  /** What goes at the end of its heading (move and remove). */
  tools?: ReactNode;
  /** The words the last note rewrote. */
  changed?: readonly ShotTextKey[];
  /** The words the last rewrite of the lines changed. */
  rewritten?: readonly ShotTextKey[];
  /** The lines are being rewritten: the opening, spoken line and speaker can't be changed. */
  rewriting?: boolean;
  /** This shot's note is being worked into its words. */
  changing?: boolean;
  /** How many of this shot's redraws were taken: a new one empties the note box. */
  redraws?: number;
  onSave: (key: ShotTextKey, value: string | number) => void;
  /** `note` is what should change first; empty for a plain redraw. */
  onRedraw: (note: string) => void;
}) {
  const t = shot.text;
  const number = place ?? shot.position + 1;
  const written = t.seconds > 0; // the script is in: seconds, sound and line exist
  const spoken = reel.sound === "voice" && reel.onScreen !== "none";
  const save = (key: ShotTextKey) => (value: string) => onSave(key, value);
  const was = (key: ShotTextKey) => changed.includes(key) || rewritten.includes(key);
  // A word a note changed keeps that label even if a rewrite touched it after.
  const label = (key: ShotTextKey) => (changed.includes(key) ? undefined : "Rewritten to fit");
  const flowing = (key: ShotTextKey) => (key === "begins" || key === "line" || key === "speaker") && rewriting;
  const words = (key: ShotTextKey) => ({ changed: was(key), changedLabel: label(key), readOnly: locked || flowing(key), shimmer: flowing(key) });
  // A line too long for its seconds makes the voice rush (D719): said here, before Make it.
  const pace = written && spoken ? paceWarning(t.line, t.seconds) : null;

  function saveSeconds(value: string) {
    const seconds = Number(value);
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > REEL_LIMITS.seconds) return void toast.error(SECONDS_RULE);
    onSave("seconds", seconds);
  }

  return (
    <li className="grid gap-5 py-4 sm:grid-cols-[150px_minmax(0,1fr)]">
      <ShotSketch key={redraws} shot={shot} number={number} busy={busy} perSketch={perSketch} mayGenerate={mayGenerate} changing={changing} takesNote={written} onRedraw={onRedraw} />
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex items-center justify-between gap-2 pb-1">
          <p className="text-xs font-semibold tracking-[0.08em] text-muted-foreground tabular-nums">
            Shot {number} · {t.label}
            {written && <> · {t.seconds} s</>}
          </p>
          {tools}
        </div>
        {written && <ShotText readOnly={locked} name="Seconds" value={String(t.seconds)} short onCommit={saveSeconds} />}
        <ShotText readOnly={locked} name="What happens" changed={was("happens")} value={t.happens} onCommit={save("happens")} />
        <ShotText readOnly={locked} name="Framing" changed={was("framing")} value={t.framing} onCommit={save("framing")} />
        <ShotText readOnly={locked} name="Movement" changed={was("movement")} value={t.movement} onCommit={save("movement")} />
        <ShotText readOnly={locked} name="Product in frame" changed={was("product")} value={t.product} onCommit={save("product")} />
        <ShotText {...words("begins")} name="How it begins" value={t.begins} fromConcept onCommit={save("begins")} />
        <ShotText readOnly={locked} name="Camera" changed={was("camera")} value={t.camera} fromConcept onCommit={save("camera")} />
        <ShotText readOnly={locked} name="Light" changed={was("light")} value={t.light} fromConcept onCommit={save("light")} />
        {written && <ShotText readOnly={locked} name="Sound" changed={was("sound")} value={t.sound} onCommit={save("sound")} />}
        {written && spoken && <ShotText {...words("line")} name="Spoken line" value={t.line} onCommit={save("line")} />}
        {pace && <p className="pb-1 text-[0.8125rem] font-medium text-warning-text">{pace}</p>}
        {written && spoken && <ShotText {...words("speaker")} name="Who says it" value={t.speaker} short onCommit={save("speaker")} />}
      </div>
    </li>
  );
}
