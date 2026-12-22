"use client";

import { toast } from "sonner";
import { REEL_LIMITS } from "@/lib/reels/constants";
import type { Reel, ReelShot, ShotTextKey } from "@/lib/reels/schema";
import { ShotSketch } from "./shot-sketch";
import { ShotText } from "./shot-text";

const SECONDS_RULE = `Seconds are a whole number from 1 to ${REEL_LIMITS.seconds}.`;

/** One shot of a rough board (board 3a): its sketch with Redraw on the left, every word of it on
 *  the right. A word is changed in place; changing it never redraws the sketch (spec item 26). */
export function ShotRow({ shot, reel, busy, perSketch, mayGenerate, onSave, onRedraw }: {
  shot: ReelShot;
  reel: Pick<Reel, "sound" | "onScreen">;
  busy: boolean;
  perSketch: number | null;
  mayGenerate: boolean;
  onSave: (key: ShotTextKey, value: string | number) => void;
  onRedraw: () => void;
}) {
  const t = shot.text;
  const number = shot.position + 1;
  const written = t.seconds > 0; // the script is in: seconds, sound and line exist
  const spoken = reel.sound === "voice" && reel.onScreen !== "none";
  const save = (key: ShotTextKey) => (value: string) => onSave(key, value);

  function saveSeconds(value: string) {
    const seconds = Number(value);
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > REEL_LIMITS.seconds) return void toast.error(SECONDS_RULE);
    onSave("seconds", seconds);
  }

  return (
    <li className="grid gap-5 py-4 sm:grid-cols-[150px_minmax(0,1fr)]">
      <ShotSketch shot={shot} number={number} busy={busy} perSketch={perSketch} mayGenerate={mayGenerate} onRedraw={onRedraw} />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="pb-1 text-xs font-semibold tracking-[0.08em] text-muted-foreground tabular-nums">
          Shot {number} · {t.label}
          {written && <> · {t.seconds} s</>}
        </p>
        {written && <ShotText name="Seconds" value={String(t.seconds)} short onCommit={saveSeconds} />}
        <ShotText name="What happens" value={t.happens} onCommit={save("happens")} />
        <ShotText name="Framing" value={t.framing} onCommit={save("framing")} />
        <ShotText name="Movement" value={t.movement} onCommit={save("movement")} />
        <ShotText name="Product in frame" value={t.product} onCommit={save("product")} />
        <ShotText name="How it begins" value={t.begins} fromConcept onCommit={save("begins")} />
        <ShotText name="Camera" value={t.camera} fromConcept onCommit={save("camera")} />
        <ShotText name="Light" value={t.light} fromConcept onCommit={save("light")} />
        {written && <ShotText name="Sound" value={t.sound} onCommit={save("sound")} />}
        {written && spoken && <ShotText name="Spoken line" value={t.line} onCommit={save("line")} />}
        {written && spoken && <ShotText name="Who says it" value={t.speaker} short onCommit={save("speaker")} />}
      </div>
    </li>
  );
}
